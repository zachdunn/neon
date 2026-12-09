import { FontLoader } from 'three/addons/loaders/FontLoader.js';
// three.js stopped publishing its example fonts to npm, so Helvetiker is vendored (MgOpen license beside it).
import fontSource from './letterforms/helvetiker.json?raw';
import evening from './letterforms/evening.json';
import hershey from './letterforms/hershey.json';
import { tube, type Tube, type Point } from './model';

const outlineFont = new FontLoader().parse(JSON.parse(fontSource));
export type LetterStyle = 'evening' | 'hershey' | 'outline';
type Glyph = { advance: number; strokes: Point[][] };
type StrokeFont = Record<string, { advance: number; strokes: number[][] }>;
const strokeFonts: Record<'evening' | 'hershey', StrokeFont> = { evening, hershey };

function glyphFor(char: string, style: LetterStyle): Glyph {
  const missing = () => new Error('This style has no glyph for “' + char + '”.');
  if (style !== 'outline') {
    const glyph = strokeFonts[style][char];
    if (!glyph) throw missing();
    return {
      advance: glyph.advance / 1000,
      strokes: glyph.strokes.map((coords) => {
        const points: Point[] = [];
        for (let i = 0; i < coords.length; i += 2)
          points.push([coords[i] / 1000, coords[i + 1] / 1000]);
        return points;
      }),
    };
  }
  const glyph = outlineFont.data.glyphs[char];
  if (!glyph) throw missing();
  const strokes: Point[][] = [];
  for (const shape of outlineFont.generateShapes(char, 1)) {
    for (const path of [shape, ...shape.holes]) {
      const points: Point[] = [];
      for (const curve of path.curves) {
        const steps = Math.max(2, Math.ceil(curve.getLength() / 0.04));
        for (const p of curve.getSpacedPoints(steps).slice(0, -1)) points.push([p.x, p.y]);
      }
      if (points.length >= 3) strokes.push([...points, points[0]]);
    }
  }
  return { advance: glyph.ha / outlineFont.data.resolution, strokes };
}

export type LetterGlyph = {
  char: string;
  /** Left and right edges of the glyph's advance, in sign units after centering. */
  start: number;
  end: number;
  /** The style has no glyph for this character, so it was left as a gap. */
  missing?: boolean;
};
export type LetterLayout = {
  glyphs: LetterGlyph[];
  /** Ink bounds of the strokes, in sign units after centering. */
  top: number;
  /** Sign units per font unit. */
  scale: number;
  bottom: number;
  contours: { name: string; groupId: string; points: Point[] }[];
};

/**
 * Lay out `text` exactly as `lettering` does: centered on the origin and
 * scaled to fit. With `gaps`, characters the style lacks leave a blank space
 * instead of throwing, so a live editor can keep typing through them.
 */
export function letterLayout(text: string, style: LetterStyle, gaps = false): LetterLayout {
  const raw: { name: string; groupId: string; points: Point[] }[] = [];
  const spans: Omit<LetterGlyph, 'start' | 'end'>[] = [];
  const edges: number[] = [0];
  let offset = 0,
    left = Infinity,
    right = -Infinity,
    top = -Infinity,
    bottom = Infinity;
  for (const char of text.normalize('NFC')) {
    const groupId = crypto.randomUUID();
    let glyph: Glyph;
    let missing = false;
    try {
      glyph = glyphFor(char, style);
    } catch (error) {
      if (!gaps) throw error;
      glyph = { advance: 0.5, strokes: [] };
      missing = true;
    }
    for (const stroke of glyph.strokes) {
      if (stroke.length < 2) continue;
      const points = stroke.map(([x, y]): Point => [x + offset, y]);
      for (const [x, y] of points) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.max(top, y);
        bottom = Math.min(bottom, y);
      }
      raw.push({ name: char, groupId, points });
    }
    spans.push(missing ? { char, missing } : { char });
    offset += glyph.advance;
    edges.push(offset);
  }
  // Text with no ink (spaces, or only missing glyphs) still needs a frame.
  if (left > right) {
    left = 0;
    right = Math.max(offset, 0.001);
    top = 0.7;
    bottom = 0;
  }
  const scale = Math.min(style === 'outline' ? 0.95 : 1.45, 4.2 / (right - left));
  const cx = (left + right) / 2,
    cy = (top + bottom) / 2;
  const x = (v: number) => (v - cx) * scale;
  return {
    glyphs: spans.map((span, i) => ({ ...span, start: x(edges[i]), end: x(edges[i + 1]) })),
    top: (top - cy) * scale,
    scale,
    bottom: (bottom - cy) * scale,
    contours: raw.map(({ name, groupId, points }) => ({
      name,
      groupId,
      points: points.map(([px, py]): Point => [x(px), (py - cy) * scale]),
    })),
  };
}

export function lettering(
  text: string,
  brush: Pick<Tube, 'color' | 'radius' | 'emission' | 'depth'>,
  style: LetterStyle = 'outline',
  options: { gaps?: boolean; trim?: boolean } = {},
) {
  const label = options.trim === false ? text : text.trim();
  const layout = letterLayout(label, style, options.gaps);
  const textGroup = { id: crypto.randomUUID(), label: label.trim(), style };
  return layout.contours.map(({ name, groupId, points }) => ({
    ...tube(name, points, brush.color),
    groupId,
    groups: [textGroup.id],
    textGroup,
    radius: Math.min(brush.radius, layout.scale * (style === 'outline' ? 0.035 : 0.016)),
    emission: brush.emission,
    depth: brush.depth,
  }));
}
