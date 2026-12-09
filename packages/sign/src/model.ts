import type { Surface } from './walls';
import type { Animation, AnimationPreset } from './animation';
export type Point = [number, number];
export type Tube = {
  id: string;
  name: string;
  groupId?: string;
  groups?: string[];
  textGroup?: { id: string; label: string; style?: 'evening' | 'hershey' | 'outline' };
  points: Point[];
  holes?: Point[][];
  svgStyle?: 'solid' | 'outline';
  svgBorder?: boolean;
  color: string;
  radius: number;
  emission: number;
  depth: number;
  bend?: 'rounded';
  smoothing?: number;
  /** Overrides the sign's animation effect for this tube's object. */ effect?: AnimationPreset;
};
// Manual groups wrap existing objects, including glyphs and imported logos.
export const selectionId = (t: Tube) => t.groups?.at(-1) ?? t.groupId ?? t.id;
// Filled faces store the outer contour in points and their cutouts in holes.
export function offsetGeometry(source: Pick<Tube, 'points' | 'holes'>, dx: number, dy: number) {
  const offset = (ring: Point[]) => ring.map(([x, y]): Point => [x + dx, y + dy]);
  return {
    points: offset(source.points),
    ...(source.holes && { holes: source.holes.map(offset) }),
  };
}
// Outlines are derived from the editable fill, so changing styles never
// discards cutouts or reconstructs the original shape from its glass tubes.
export function displayTubes(t: Tube): Tube[] {
  if (t.svgStyle !== 'outline' || !t.holes) return [t];
  if (t.svgBorder) return []; // The SVG already supplies a tube for this edge.
  return [t.points, ...t.holes].map((ring) => {
    const points: Point[] = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i - 1],
        b = ring[i];
      if (a) {
        const steps = Math.min(64, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.075));
        for (let j = 1; j < steps; j++)
          points.push([a[0] + ((b[0] - a[0]) * j) / steps, a[1] + ((b[1] - a[1]) * j) / steps]);
      }
      points.push(b);
    }
    return { ...t, points, holes: undefined };
  });
}
export type Project = {
  name: string;
  showMounts?: boolean;
  wall: Surface;
  tubes: Tube[];
  animation?: Animation;
};
export function tube(name: string, points: Point[], color = '#ff58ad'): Tube {
  return { id: crypto.randomUUID(), name, points, color, radius: 0.025, emission: 2, depth: 0 };
}
