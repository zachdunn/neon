import type { Point } from '@neon-signs/sign';

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// SVG curves have many baked samples. Keep corners and space the remaining
// handles by arc length, then deform the intervening samples during a drag.
export function contourHandles(ring: Point[]) {
  const closed = ring.length > 2 && distance(ring[0], ring[ring.length - 1]) < 0.000001;
  const count = ring.length - (closed ? 1 : 0);
  const lengths = [0];
  for (let i = 1; i < ring.length; i++)
    lengths.push(lengths[i - 1] + distance(ring[i], ring[i - 1]));
  const length = lengths.at(-1)!;
  const spacing = Math.max(length / 28, Math.min(0.19, length / 7));
  const indices = [0];
  for (let i = 1; i < count; i++) {
    const a = ring[i - 1],
      b = ring[i],
      c = ring[(i + 1) % count];
    const dot = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]);
    const corner = dot < 0.89 * distance(a, b) * distance(b, c);
    if (
      corner ||
      (!closed && i === count - 1) ||
      (lengths[i] - lengths[indices.at(-1)!] >= spacing && length - lengths[i] >= spacing * 0.45)
    )
      indices.push(i);
  }
  return { indices, closed, lengths, length, count };
}

export function dragContour(
  ring: Point[],
  index: number,
  handles: ReturnType<typeof contourHandles>,
) {
  const { indices, closed, lengths, length, count } = handles;
  const slot = indices.indexOf(index);
  const prev = indices[slot - 1] ?? (closed ? indices.at(-1)! : index);
  const next = indices[slot + 1] ?? (closed ? 0 : index);
  const center = lengths[index];
  const left = center - lengths[prev] + (prev > index ? length : 0);
  const right = lengths[next] - center + (next < index ? length : 0);
  const original = ring.slice();
  // A smooth taper moves nearby samples with the handle and leaves both
  // neighboring handles fixed. Cache the weights for this pointer gesture.
  const weights = lengths.slice(0, count).map((s, i) => {
    if (i === index) return 1;
    let forward = s - center,
      back = center - s;
    if (closed && forward < 0) forward += length;
    if (closed && back < 0) back += length;
    let w = 0;
    if (forward > 0 && forward < right) w = 1 - forward / right;
    if (back > 0 && back < left) w = 1 - back / left;
    return w * w * (3 - 2 * w);
  });
  return (p: Point) => {
    const dx = p[0] - original[index][0],
      dy = p[1] - original[index][1];
    weights.forEach((w, i) => {
      if (w > 0) ring[i] = [original[i][0] + dx * w, original[i][1] + dy * w];
    });
    if (closed) ring[count] = [...ring[0]];
  };
}
