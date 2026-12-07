import * as THREE from "three";
import type { Tube } from "./model";

// Straight runs and tangent circular bends, like a tube formed around a mandrel.
class BentLoop extends THREE.Curve<THREE.Vector3> {
  private path = new THREE.Path();
  private depth: number;

  constructor(tube: Tube, corners: THREE.Vector3[]) {
    super();
    this.depth = tube.depth;
    const points = corners.map((p) => new THREE.Vector2(p.x, p.y));
    points.forEach((p, i) => {
      const incoming = p.clone().sub(points[(i + points.length - 1) % points.length]);
      const outgoing = points[(i + 1) % points.length].clone().sub(p);
      const limit = 0.45 * Math.min(incoming.length(), outgoing.length());
      incoming.normalize();
      outgoing.normalize();
      const turn = Math.atan2(incoming.cross(outgoing), incoming.dot(outgoing));
      const tangent = Math.tan(Math.abs(turn) / 2);
      const setback = Math.min(limit, 3.5 * tube.radius * tangent);
      const entry = p.clone().addScaledVector(incoming, -setback);
      if (i === 0) this.path.moveTo(entry.x, entry.y);
      else this.path.lineTo(entry.x, entry.y);
      if (tangent < 1e-6 || !setback) return;
      const radius = setback / tangent;
      const normal = new THREE.Vector2(-incoming.y, incoming.x);
      const center = entry.clone().addScaledVector(normal, Math.sign(turn) * radius);
      const angle = Math.atan2(entry.y - center.y, entry.x - center.x);
      this.path.absarc(center.x, center.y, radius, angle, angle + turn, turn < 0);
    });
    this.path.closePath();
  }

  getPoint(t: number, target = new THREE.Vector3()) {
    const p = this.path.getPoint(t);
    return target.set(p.x, p.y, this.depth);
  }
}

// Filter in units of path length so slow pointer motion does not pull the
// centerline toward densely sampled parts of a stroke.
function smoothStroke(points: THREE.Vector3[], width: number, closed: boolean) {
  if (points.length < 3 || width <= 0) return points;
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    lengths.push(lengths[i - 1] + points[i].distanceTo(points[i - 1]));
  }
  const last = points.length - 1;
  const length = lengths[last] + (closed ? points[last].distanceTo(points[0]) : 0);
  const reach = Math.min(width, length / 4);
  if (reach < 1e-6) return points;

  function sample(distance: number) {
    const d = closed ? (distance + length) % length : distance;
    let lo = 0,
      hi = last;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (lengths[mid] <= d) lo = mid;
      else hi = mid - 1;
    }
    const next = (lo + 1) % points.length;
    const span = (next === 0 ? length : lengths[next]) - lengths[lo];
    return points[lo].clone().lerp(points[next], span > 0 ? (d - lengths[lo]) / span : 0);
  }
  return points.map((p, i) => {
    // Taper the filter near open ends, preserving their exact positions.
    const r = closed ? reach : Math.min(reach, lengths[i], length - lengths[i]);
    if (r < 1e-6) return p;
    const result = p.clone().multiplyScalar(6);
    result.addScaledVector(sample(lengths[i] - r / 2), 4);
    result.addScaledVector(sample(lengths[i] + r / 2), 4);
    result.add(sample(lengths[i] - r)).add(sample(lengths[i] + r));
    return result.multiplyScalar(1 / 16);
  });
}

export function tubePath(t: Tube) {
  const points = t.points.map(([x, y]) => new THREE.Vector3(x, y, t.depth));
  const closed =
    points.length > 3 && points[0].distanceToSquared(points[points.length - 1]) < 1e-12;
  if (closed) points.pop();
  const path =
    closed && t.bend === "rounded"
      ? new BentLoop(t, points)
      : new THREE.CatmullRomCurve3(
          smoothStroke(points, t.smoothing ?? 0, closed),
          closed,
          "centripetal",
        );
  const segments = Math.min(
    1024,
    Math.max(32, points.length * 4, Math.ceil(path.getLength() / 0.012)),
  );
  return { t, c: path, closed, segments };
}
