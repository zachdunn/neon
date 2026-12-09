import type { Point, Tube } from '@neon-signs/sign';

// Resolve touch proximity in screen pixels so zooming never shrinks the hit area.
export function draftHit(svg: SVGSVGElement, event: PointerEvent, tubes: Tube[]) {
  const exact = event.target as SVGElement;
  if (event.pointerType !== 'touch' || exact.dataset.index !== undefined) return exact;
  const matrix = svg.getScreenCTM()!;
  const local = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  const scale = Math.hypot(matrix.a, matrix.b);
  const x = local.x,
    y = -local.y;
  let closest: SVGElement | undefined;
  let best = 20 / scale;
  for (const dot of Array.from(svg.querySelectorAll<SVGCircleElement>('circle[data-index]'))) {
    if (exact.dataset.tube && exact.dataset.tube !== dot.dataset.tube) continue;
    const distance = Math.hypot(dot.cx.baseVal.value - x, dot.cy.baseVal.value + y);
    if (distance < best) {
      best = distance;
      closest = dot;
    }
  }
  if (closest || exact.dataset.tube) return closest ?? exact;

  const models = new Map(tubes.map((t) => [t.id, t]));
  best = 14 / scale;
  // Test the actual rendered polylines, including smoothed strokes and cutouts.
  for (const element of Array.from(
    svg.querySelectorAll<SVGGraphicsElement>('path[data-tube],polyline[data-tube]'),
  ).reverse()) {
    const box = element.getBoundingClientRect();
    if (
      event.clientX < box.left - 18 ||
      event.clientX > box.right + 18 ||
      event.clientY < box.top - 18 ||
      event.clientY > box.bottom + 18
    )
      continue;
    const t = models.get(element.dataset.tube!)!;
    const line = element instanceof SVGPolylineElement;
    const contours: Point[][] = line
      ? [Array.from(element.points, (p) => [p.x, -p.y] as Point)]
      : [t.points, ...(t.holes ?? [])];
    for (const ring of contours) {
      for (let i = line ? 1 : 0; i < ring.length; i++) {
        const [ax, ay] = ring[(i + ring.length - 1) % ring.length],
          [bx, by] = ring[i];
        const dx = bx - ax,
          dy = by - ay;
        const u = Math.max(
          0,
          Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)),
        );
        const distance = Math.hypot(x - ax - u * dx, y - ay - u * dy) - (line ? t.radius : 0);
        if (distance < best) {
          best = distance;
          closest = element;
        }
      }
    }
  }
  return closest ?? exact;
}
