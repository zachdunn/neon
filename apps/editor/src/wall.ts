import * as THREE from 'three';

const width = 6,
  height = 4,
  depth = 0.46;

// Give each face three rings inside its edge radius, including the thin returns.
// The sign, wall light map and mounting hardware all use front z = 0.
function edgeSpacing(value: number, extent: number, segments: number) {
  const i = Math.round((value / extent + 0.5) * segments);
  const ring = Math.min(i, segments - i);
  const edge = 0.07;
  if (ring < 3) return Math.sign(value) * (extent / 2 - (edge * ring) / 3);
  return ((i - 3) / (segments - 6)) * (extent - 2 * edge) - extent / 2 + edge;
}

export function wallGeometry() {
  const nx = 240,
    ny = 160,
    nz = 14;
  const geometry = new THREE.BoxGeometry(width, height, depth, nx, ny, nz);
  const { position, normal, uv } = geometry.attributes;
  const weights = new Float32Array(position.count);
  const vertex = new THREE.Vector3(),
    core = new THREE.Vector3(),
    direction = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const x = edgeSpacing(position.getX(i), width, nx);
    const y = edgeSpacing(position.getY(i), height, ny);
    const z = edgeSpacing(position.getZ(i), depth, nz);
    const side = normal.getX(i),
      cap = normal.getY(i),
      back = normal.getZ(i) < 0;
    const inset = depth / 2 - z;
    // Unfold the side textures from the face. Mortar courses stay level
    // around the corner and the aggregate keeps its original texel density.
    const u = side
      ? side > 0
        ? 1 + inset / width
        : -inset / width
      : back
        ? 0.5 - x / width
        : 0.5 + x / width;
    const v = cap ? (cap > 0 ? 1 + inset / height : -inset / height) : 0.5 + y / height;
    uv.setXY(i, u, v);

    // Slight variation in the arris avoids a perfectly milled perimeter.
    const radius =
      0.044 + 0.009 * Math.sin(17 * x + 13 * y + 7 * z) + 0.005 * Math.sin(39 * y - 31 * x);
    vertex.set(x, y, z);
    core.set(
      THREE.MathUtils.clamp(x, -width / 2 + radius, width / 2 - radius),
      THREE.MathUtils.clamp(y, -height / 2 + radius, height / 2 - radius),
      THREE.MathUtils.clamp(z, -depth / 2 + radius, depth / 2 - radius),
    );
    direction.subVectors(vertex, core).normalize();
    vertex.copy(core).addScaledVector(direction, radius);
    position.setXYZ(i, vertex.x, vertex.y, vertex.z - depth / 2);
    normal.setXYZ(i, direction.x, direction.y, direction.z);
    // Fade scanned displacement where unfolded UV islands meet. Their shared
    // border vertices then stay coincident around the entire closed shell.
    const margin = side
      ? Math.min(height / 2 - Math.abs(y), depth / 2 - Math.abs(z))
      : cap
        ? Math.min(width / 2 - Math.abs(x), depth / 2 - Math.abs(z))
        : Math.min(width / 2 - Math.abs(x), height / 2 - Math.abs(y));
    weights[i] = THREE.MathUtils.smoothstep(margin, 0, 0.065);
  }
  geometry.setAttribute('reliefWeight', new THREE.BufferAttribute(weights, 1));
  return geometry;
}

export function wallFaces(front: THREE.MeshStandardMaterial) {
  const returns = front.clone();
  returns.lightMap = null;
  for (const material of [front, returns]) {
    material.onBeforeCompile = (shader) => {
      // Tube spill is already integrated along the whole path in WallLight.
      // Discrete point samples are for nearby objects and cause pin highlights here.
      const wallLighting = THREE.ShaderChunk.lights_fragment_begin.replace(
        '( NUM_POINT_LIGHTS > 0 )',
        '0',
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_begin>',
        wallLighting,
      );
      if (material.displacementMap) {
        shader.vertexShader =
          'attribute float reliefWeight;\n' +
          shader.vertexShader.replace(
            '#include <displacementmap_vertex>',
            `vec3 basePosition=transformed;
           #include <displacementmap_vertex>
           transformed=mix(basePosition,transformed,reliefWeight);`,
          );
      }
    };
  }
  return { front, faces: [returns, returns, returns, returns, front, returns] };
}
