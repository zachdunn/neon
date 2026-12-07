import * as THREE from "three/webgpu";
import { pass } from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export async function createGPU(canvas?: HTMLCanvasElement) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
  try {
    await renderer.init();
    // Do not silently label the renderer's internal WebGL backend as WebGPU.
    if (!("isWebGPUBackend" in renderer.backend && renderer.backend.isWebGPUBackend))
      throw new Error("Native WebGPU unavailable");
    return renderer;
  } catch (error) {
    renderer.dispose();
    throw error;
  }
}
export function gpuEnvironment(renderer: THREE.WebGPURenderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const strip = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 5, 0.12),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 8, 8) }),
  );
  strip.position.set(-2, 1, 2);
  strip.rotation.z = -0.35;
  room.add(strip);
  const target = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  return target.texture;
}
export function gpuPipeline(
  renderer: THREE.WebGPURenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
) {
  const post = new THREE.PostProcessing(renderer);
  const scenePass = pass(scene, camera);
  const color = scenePass.getTextureNode("output");
  const glow = bloom(color, 0.65, 0.5, 0.85);
  post.outputNode = color.add(glow);
  return {
    render: () => post.render(),
    setSize: (_w: number, _h: number) => {},
    setBloom: (v: number) => {
      glow.strength.value = v;
    },
    dispose: () => post.dispose(),
  };
}
