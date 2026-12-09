import type { Curve, Vector3 } from 'three';

// Estimate density from the finished tube's arc length, so adding control points
// to a drawing or importing a finely sampled outline doesn't add hardware.
export function bracketPositions(path: Curve<Vector3>, closed: boolean): Vector3[] {
  const length = path.getLength();
  if (!(length > 0)) return [];
  const count = Math.min(10, Math.max(length < 0.36 ? 1 : 2, Math.round(length / 1.55)));
  if (count === 1) return [path.getPointAt(0.5)];

  const perBracket = 32;
  const steps = count * perBracket;
  const points = path.getSpacedPoints(steps);
  const pointAt = (i: number) => points[closed ? (i + steps) % steps : i];

  // Measure how much straight tube surrounds each candidate. On a straight run
  // the chord spans the full arc length. At a kink or a hairpin it falls short.
  const clearance = points.slice(0, steps).map((_, i) => {
    let reach = 0;
    for (let r = 1; r <= perBracket / 2; r++) {
      if (!closed && (i - r < 0 || i + r > steps)) break;
      const arc = (2 * r * length) / steps;
      if (pointAt(i - r).distanceTo(pointAt(i + r)) < arc * 0.9995) break;
      reach = r;
    }
    return reach;
  });

  // Start from equal spacing. Allow small shifts toward the middles of long
  // runs while reserving a separate interval for each support. A loop can
  // rotate the starting pattern; open ends keep their half-interval margins.
  let bestScore = -Infinity;
  let best: number[] = [];
  const phases = closed ? perBracket : 1;
  for (let phase = 0; phase < phases; phase++) {
    const positions: number[] = [];
    let score = 0;
    for (let j = 0; j < count; j++) {
      const center = (j + 0.5) * perBracket + phase;
      let bestLocal = -Infinity;
      let chosen = 0;
      for (let shift = -8; shift <= 8; shift++) {
        const i = (center + shift) % steps;
        const value = clearance[i] - (shift * shift) / perBracket;
        if (value > bestLocal) {
          bestLocal = value;
          chosen = i;
        }
      }
      positions.push(chosen);
      score += bestLocal;
    }
    if (score > bestScore) {
      bestScore = score;
      best = positions;
    }
  }
  return best.map((i) => points[i]);
}
