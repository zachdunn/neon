import * as THREE from 'three';
import type { Tube } from '@neon-signs/sign';

// Integrate the light reaching the wall along each straight piece of a curved tube.
export class WallLight {
  private target = new THREE.WebGLRenderTarget(240, 160, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
  });
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private geometry = new THREE.InstancedBufferGeometry();
  private material = new THREE.ShaderMaterial({
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      attribute vec3 startPoint, endPoint, radiance;
      varying vec2 wallPoint;
      varying vec3 a, b, energy;
      void main() {
        wallPoint = position.xy * vec2(3., 2.);
        a = startPoint; b = endPoint; energy = radiance;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      varying vec2 wallPoint;
      varying vec3 a, b, energy;
      void main() {
        vec2 line = b.xy - a.xy;
        float len = max(length(line), 0.00001);
        vec2 delta = wallPoint - a.xy;
        float u = dot(delta, line / len);
        float h = max(a.z, 0.015);
        float d2 = max(dot(delta,delta) - u*u, 0.) + h*h;
        float v = len - u;
        float irradiance = h/d2 * (u/sqrt(d2+u*u) + v/sqrt(d2+v*v));
        gl_FragColor = vec4(energy * max(irradiance, 0.), 1.);
      }`,
  });

  constructor() {
    const plane = new THREE.PlaneGeometry(2, 2);
    this.geometry.setIndex(plane.index);
    this.geometry.setAttribute('position', plane.getAttribute('position'));
    const mesh = new THREE.Mesh(this.geometry, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.target.texture.colorSpace = THREE.LinearSRGBColorSpace;
  }

  get texture() {
    return this.target.texture;
  }

  // Each segment's tube and full-power radiance, so an animation can dim
  // tubes by rewriting one attribute instead of rebuilding the geometry.
  private segmentTubes: string[] = [];
  private baseRadiance = new Float32Array();

  update(
    renderer: THREE.WebGLRenderer,
    paths: { t: Tube; c: THREE.Curve<THREE.Vector3> }[],
    gap: number,
  ) {
    const starts: number[] = [],
      ends: number[] = [],
      colors: number[] = [];
    this.segmentTubes = [];
    for (const { t, c } of paths) {
      if (t.emission <= 0) continue;
      const count = Math.min(256, Math.max(1, Math.ceil(c.getLength() / 0.12)));
      const points = c.getSpacedPoints(count);
      const color = new THREE.Color(t.color).multiplyScalar((0.55 * t.emission * t.radius) / 0.025);
      for (let i = 0; i < count; i++) {
        const a = points[i],
          b = points[i + 1];
        starts.push(a.x, a.y, a.z + gap);
        ends.push(b.x, b.y, b.z + gap);
        colors.push(color.r, color.g, color.b);
        this.segmentTubes.push(t.id);
      }
    }
    this.geometry.dispose();
    for (const [name, data] of [
      ['startPoint', starts],
      ['endPoint', ends],
      ['radiance', colors],
    ] as const) {
      this.geometry.setAttribute(
        name,
        new THREE.InstancedBufferAttribute(new Float32Array(data), 3),
      );
    }
    this.geometry.instanceCount = starts.length / 3;
    this.baseRadiance = new Float32Array(colors);
    this.draw(renderer);
  }

  /** Scale each tube's light by its level (0 to 1), keyed by tube id. */
  setLevels(renderer: THREE.WebGLRenderer, levels: ReadonlyMap<string, number> | null) {
    const radiance = this.geometry.getAttribute('radiance') as
      | THREE.InstancedBufferAttribute
      | undefined;
    if (!radiance) return;
    const out = radiance.array as Float32Array;
    for (let i = 0; i < this.segmentTubes.length; i++) {
      const level = levels?.get(this.segmentTubes[i]) ?? 1;
      for (let k = 0; k < 3; k++) out[i * 3 + k] = this.baseRadiance[i * 3 + k] * level;
    }
    radiance.needsUpdate = true;
    this.draw(renderer);
  }

  private draw(renderer: THREE.WebGLRenderer) {
    const previous = renderer.getRenderTarget();
    this.scene.background = new THREE.Color(0);
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(previous);
  }
}
