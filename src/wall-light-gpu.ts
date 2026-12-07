import * as THREE from "three/webgpu";
import {
  attribute,
  positionGeometry,
  vec2,
  vec4,
  varying,
  float,
  dot,
  length,
  max,
  sqrt,
} from "three/tsl";
import type { Tube } from "./model";

export class GPUWallLight {
  private target = new THREE.RenderTarget(240, 160, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
  });
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private geometry = new THREE.InstancedBufferGeometry();
  constructor() {
    const plane = new THREE.PlaneGeometry(2, 2);
    this.geometry.setIndex(plane.index);
    this.geometry.setAttribute("position", plane.getAttribute("position"));
    const material = new THREE.MeshBasicNodeMaterial({
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    material.vertexNode = vec4(positionGeometry.xy, 0, 1);
    const p = varying(positionGeometry.xy.mul(vec2(3, 2)));
    const a = varying(attribute("startPoint", "vec3"));
    const b = varying(attribute("endPoint", "vec3"));
    const energy = varying(attribute("radiance", "vec3"));
    const line = b.xy.sub(a.xy);
    const len = max(length(line), float(0.00001));
    const delta = p.sub(a.xy);
    const u = dot(delta, line.div(len));
    const h = max(a.z, float(0.015));
    const d2 = max(dot(delta, delta).sub(u.mul(u)), float(0)).add(h.mul(h));
    const v = len.sub(u);
    const irradiance = h
      .div(d2)
      .mul(u.div(sqrt(d2.add(u.mul(u)))).add(v.div(sqrt(d2.add(v.mul(v))))));
    material.fragmentNode = vec4(energy.mul(max(irradiance, float(0))), 1);
    const mesh = new THREE.Mesh(this.geometry, material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.scene.background = new THREE.Color(0);
    this.target.texture.colorSpace = THREE.LinearSRGBColorSpace;
  }
  get texture() {
    return this.target.texture;
  }
  update(
    renderer: THREE.WebGPURenderer,
    paths: { t: Tube; c: THREE.Curve<THREE.Vector3> }[],
    gap: number,
  ) {
    const starts: number[] = [],
      ends: number[] = [],
      colors: number[] = [];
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
      }
    }
    this.geometry.dispose();
    for (const [name, data] of [
      ["startPoint", starts],
      ["endPoint", ends],
      ["radiance", colors],
    ] as const)
      this.geometry.setAttribute(
        name,
        new THREE.InstancedBufferAttribute(new Float32Array(data), 3),
      );
    this.geometry.instanceCount = starts.length / 3;
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(previous);
  }
}
