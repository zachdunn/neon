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

export function lettering(
  text: string,
  brush: Pick<Tube, 'color' | 'radius' | 'emission' | 'depth'>,
  style: LetterStyle = 'outline',
) {
  const contours: { name: string; groupId: string; points: Point[] }[] = [];
  let offset = 0,
    left = Infinity,
    right = -Infinity,
    top = -Infinity,
    bottom = Infinity;
  for (const char of text.trim().normalize('NFC')) {
    const groupId = crypto.randomUUID();
    const glyph = glyphFor(char, style);
    for (const stroke of glyph.strokes) {
      if (stroke.length < 2) continue;
      const points = stroke.map(([x, y]): Point => [x + offset, y]);
      for (const [x, y] of points) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.max(top, y);
        bottom = Math.min(bottom, y);
      }
      contours.push({ name: char, groupId, points });
    }
    offset += glyph.advance;
  }
  const textGroup = { id: crypto.randomUUID(), label: text.trim() };
  const scale = Math.min(style === 'outline' ? 0.95 : 1.45, 4.2 / (right - left));
  return contours.map(({ name, groupId, points }) => ({
    ...tube(
      name,
      points.map(([x, y]) => [(x - (left + right) / 2) * scale, (y - (top + bottom) / 2) * scale]),
      brush.color,
    ),
    groupId,
    groups: [textGroup.id],
    textGroup,
    radius: Math.min(brush.radius, scale * (style === 'outline' ? 0.035 : 0.016)),
    emission: brush.emission,
    depth: brush.depth,
  }));
}
