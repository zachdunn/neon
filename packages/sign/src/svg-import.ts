import { Box2, ShapeUtils, Vector2 } from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { tube, type Point, type Tube } from './model';

const tooComplex = 'This SVG is too detailed. Try a simpler outline.';
const flatten =
  'Export the artwork as plain vector paths, with text and clipped shapes converted to outlines.';

// Decode CSS colors in the browser's sRGB canvas so every tube gets the same
// six-digit color format used by the editor, color picker and project export.
const paintSample = document.createElement('canvas');
paintSample.width = paintSample.height = 1;
const paintContext = paintSample.getContext('2d', { willReadFrequently: true });

function tubeColor(paint: string | undefined, node: SVGElement, brushColor: string): string | null {
  if (!paint || paint === 'none') return null;
  if (paint.toLowerCase() === 'currentcolor') {
    let owner: Element | null = node;
    while (owner) {
      const value = (owner as SVGElement).style?.color || owner.getAttribute('color');
      if (value && !/^(currentcolor|inherit|unset)$/i.test(value)) {
        paint = value;
        break;
      }
      owner = owner.parentElement;
    }
  }
  if (
    !paintContext ||
    !CSS.supports('color', paint) ||
    /^(var\(|inherit$|unset$|currentcolor$)/i.test(paint)
  )
    return brushColor;
  paintContext.clearRect(0, 0, 1, 1);
  paintContext.fillStyle = paint;
  paintContext.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = paintContext.getImageData(0, 0, 1, 1).data;
  if (a === 0) return null;
  // Black (including the SVG default fill) needs a luminous substitute.
  if (r === 0 && g === 0 && b === 0) return brushColor;
  return '#' + [r, g, b].map((channel) => channel.toString(16).padStart(2, '0')).join('');
}

type SvgStyle = {
  visibility?: string;
  opacity: number;
  stroke?: string;
  strokeOpacity: number;
  strokeWidth: number;
  fill?: string;
  fillOpacity: number;
};

export function svgTubes(
  source: string,
  name: string,
  anchor: Point,
  brush: Pick<Tube, 'color' | 'emission' | 'depth' | 'radius'>,
) {
  if (source.length > 256_000) throw new Error(tooComplex);
  if (/<!ENTITY/i.test(source)) throw new Error(flatten);
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.localName !== 'svg' || doc.querySelector('parsererror'))
    throw new Error('Choose a valid SVG file or paste its SVG markup.');
  if (root.querySelectorAll('*').length > 1200) throw new Error(tooComplex);
  // Only pass inert drawing data to the loader. Never mount source markup.
  for (const node of Array.from(
    root.querySelectorAll('metadata, title, desc, script, foreignObject, defs > :not(style)'),
  ))
    node.remove();
  for (const node of [root, ...Array.from(root.querySelectorAll('*'))]) {
    const style = (node as SVGElement).style;
    if (
      node.getAttribute('display') === 'none' ||
      style?.display === 'none' ||
      node.getAttribute('opacity') === '0' ||
      style?.opacity === '0'
    )
      node.remove();
  }
  if (!doc.documentElement) throw new Error('This SVG has no visible outlines.');
  if (
    root.hasAttribute('clip-path') ||
    root.hasAttribute('mask') ||
    root.querySelector(
      'image, text, use, svg, style, symbol, mask, clipPath, [clip-path], [mask]',
    ) ||
    [root, ...Array.from(root.querySelectorAll('[style]'))].some((n) =>
      /(?:clip-path|mask)\s*:/i.test(n.getAttribute('style') ?? ''),
    )
  ) {
    throw new Error(flatten);
  }

  const bounds = new Box2();
  const parts: { rings: Vector2[][]; color: string; solid: boolean; bordered?: boolean }[] = [];
  let contourCount = 0;
  let pointCount = 0;
  let data;
  try {
    data = new SVGLoader().parse(new XMLSerializer().serializeToString(root));
  } catch {
    throw new Error('Could not read the SVG geometry. Try exporting the paths again.');
  }
  for (const path of data.paths) {
    // SVGLoader types userData loosely; parse() always sets the computed style and source node.
    const { style, node } = path.userData as { style: SvgStyle; node: SVGElement };
    if (style.visibility === 'hidden' || style.visibility === 'collapse' || style.opacity === 0)
      continue;
    const stroke =
      style.strokeOpacity > 0 && style.strokeWidth > 0
        ? tubeColor(style.stroke, node, brush.color)
        : null;
    const fill = style.fillOpacity > 0 ? tubeColor(style.fill, node, brush.color) : null;
    if (!stroke && !fill) continue;
    // Bound the work before asking the loader to classify holes by SVG fill rule.
    for (const sub of path.subPaths) {
      if (sub.curves.length > 1500) throw new Error(tooComplex);
      const samples = sub.getPoints(16);
      pointCount += samples.length;
      if (++contourCount > 32 || pointCount > 3500) throw new Error(tooComplex);
      for (const p of samples) {
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y))
          throw new Error('This SVG contains invalid coordinates.');
      }
    }
    if (fill && node.localName !== 'line') {
      for (const shape of SVGLoader.createShapes(path)) {
        const rings = [shape, ...shape.holes].map((ring) => ring.getPoints(16));
        if (rings[0].length >= 3 && ShapeUtils.area(rings[0]) !== 0)
          parts.push({ rings, color: fill, solid: true, bordered: !!stroke });
      }
    }
    if (stroke) {
      for (const sub of path.subPaths) {
        const points = sub.getPoints(16);
        if (points.length >= 2) parts.push({ rings: [points], color: stroke, solid: false });
      }
    }
  }
  for (const part of parts)
    for (const ring of part.rings) for (const point of ring) bounds.expandByPoint(point);
  const size = bounds.getSize(new Vector2());
  if (!Math.max(size.x, size.y)) throw new Error('This SVG has no visible vector outlines.');
  const scale = Math.min(3.6 / size.x, 2.2 / size.y);
  const center = bounds.getCenter(new Vector2());
  const groupId = crypto.randomUUID();
  const tubes: Tube[] = [];
  let total = 0;
  function toEditorPoints(contour: Vector2[], solid: boolean) {
    const points: Point[] = [];
    for (const p of contour) {
      const x = anchor[0] + (p.x - center.x) * scale,
        y = anchor[1] - (p.y - center.y) * scale;
      if (!Number.isFinite(x) || !Number.isFinite(y))
        throw new Error('This SVG contains invalid coordinates.');
      const prev = points.at(-1);
      if (prev) {
        const distance = Math.hypot(x - prev[0], y - prev[1]);
        if (distance < 0.00001) continue;
        // Keep straight segments straight when the editor fits its glass spline.
        const steps = solid ? 1 : Math.ceil(distance / 0.085);
        if (total + points.length + steps > 3500) throw new Error(tooComplex);
        for (let i = 1; i < steps; i++)
          points.push([
            prev[0] + ((x - prev[0]) * i) / steps,
            prev[1] + ((y - prev[1]) * i) / steps,
          ]);
      }
      points.push([x, y]);
      if (total + points.length > 3500) throw new Error(tooComplex);
    }
    const first = points[0],
      last = points.at(-1);
    if (solid && first && last && (first[0] !== last[0] || first[1] !== last[1]))
      points.push([...first]);
    total += points.length;
    return points;
  }
  for (const { rings, color, solid, bordered } of parts) {
    const [points, ...holes] = rings.map((ring) => toEditorPoints(ring, solid));
    if (points.length < (solid ? 4 : 2)) continue;
    tubes.push({
      ...tube(name, points, color),
      groupId,
      svgStyle: 'solid',
      ...(bordered && { svgBorder: true }),
      radius: brush.radius,
      emission: brush.emission,
      depth: brush.depth,
      ...(solid && { holes: holes.filter((ring) => ring.length >= 4) }),
    });
  }
  if (!tubes.length) throw new Error('This SVG has no visible vector outlines.');
  return tubes;
}
