import { FontLoader } from "three/addons/loaders/FontLoader.js";
import fontSource from "three/examples/fonts/helvetiker_regular.typeface.json?raw";
import { tube, type Tube, type Point } from "./model";

const font = new FontLoader().parse(JSON.parse(fontSource));

export function lettering(
  text: string,
  brush: Pick<Tube, "color" | "radius" | "emission" | "depth">,
) {
  const contours: { name: string; groupId: string; points: Point[] }[] = [];
  let offset = 0;
  let left = Infinity,
    right = -Infinity,
    top = -Infinity,
    bottom = Infinity;
  for (const char of text.trim()) {
    const groupId = crypto.randomUUID();
    const glyph = font.data.glyphs[char];
    if (!glyph) throw new Error("This lettering font does not include " + char + ".");
    for (const shape of font.generateShapes(char, 1)) {
      for (const path of [shape, ...shape.holes]) {
        const points: Point[] = [];
        for (const curve of path.curves) {
          const steps = Math.max(2, Math.ceil(curve.getLength() / 0.04));
          for (const p of curve.getSpacedPoints(steps).slice(0, -1)) {
            const x = p.x + offset,
              y = p.y;
            points.push([x, y]);
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.max(top, y);
            bottom = Math.min(bottom, y);
          }
        }
        if (points.length < 3) continue;
        points.push([...points[0]]);
        contours.push({ name: char, groupId, points });
      }
    }
    offset += glyph.ha / font.data.resolution;
  }
  const scale = Math.min(0.95, 4.2 / (right - left));
  return contours.map(({ name, groupId, points }) => ({
    ...tube(
      name,
      points.map(([x, y]) => [(x - (left + right) / 2) * scale, (y - (top + bottom) / 2) * scale]),
      brush.color,
    ),
    groupId,
    radius: Math.min(brush.radius, scale * 0.035),
    emission: brush.emission,
    depth: brush.depth,
  }));
}
