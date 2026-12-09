import { Box3, Group, Matrix4, Mesh, Triangle, Vector3 } from 'three';

export type ScreenBounds = { left: number; top: number; right: number; bottom: number };

// Test the glass geometry in screen space. A group can have widely separated
// members, and even a single filled SVG can have a large hole in its bounds.
export function crossingObjects(group: Group, projection: Matrix4, rect: ScreenBounds) {
  const selection = new Box3(
    new Vector3(rect.left, rect.top, -1),
    new Vector3(rect.right, rect.bottom, 1),
  );
  const hits = new Set<string>();
  const transform = new Matrix4(),
    bounds = new Box3(),
    vertex = new Vector3(),
    triangle = new Triangle();
  for (const mesh of group.children) {
    if (!(mesh instanceof Mesh) || !mesh.userData.id || hits.has(mesh.userData.id)) continue;
    const geometry = mesh.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    transform.multiplyMatrices(projection, mesh.matrixWorld);
    bounds.copy(geometry.boundingBox!).applyMatrix4(transform);
    if (!selection.intersectsBox(bounds)) continue;
    const id = mesh.userData.id as string;
    if (selection.containsBox(bounds)) {
      hits.add(id);
      continue;
    }

    const positions = geometry.getAttribute('position');
    const projected = new Float64Array(positions.count * 3);
    for (let i = 0; i < positions.count; i++) {
      vertex.fromBufferAttribute(positions, i).applyMatrix4(transform);
      vertex.toArray(projected, i * 3);
      if (selection.containsPoint(vertex)) {
        hits.add(id);
        break;
      }
    }
    if (hits.has(id)) continue;
    const indices = geometry.index;
    const count = indices?.count ?? positions.count;
    for (let i = 0; i < count; i += 3) {
      triangle.a.fromArray(projected, 3 * (indices ? indices.getX(i) : i));
      triangle.b.fromArray(projected, 3 * (indices ? indices.getX(i + 1) : i + 1));
      triangle.c.fromArray(projected, 3 * (indices ? indices.getX(i + 2) : i + 2));
      if (selection.intersectsTriangle(triangle)) {
        hits.add(id);
        break;
      }
    }
  }
  return hits;
}
