import * as THREE from "three";
import type { WebGPURenderer } from "three/webgpu";
import {
  readPreferences,
  writePreferences,
  pixelRatio,
  type RendererPreference,
  type Quality,
} from "./render-preferences";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { presets, tube, type Project, type Point, type Tube } from "./model";
import { bracketPositions } from "./bracket-placement";
import { tubePath } from "./tube-path";
import { wallGeometry, wallFaces } from "./wall";
import { WallLight } from "./wall-light";
import { workspace } from "./workspace";
import { bindZoom } from "./zoom";
import { draftEditor } from "./draft";
import "./style.css";
const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = workspace;
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => el<HTMLInputElement>(id);
const num = (id: string) => Number(input(id).value);
let project: Project = presets[0].create(),
  selected: string | null = null,
  mode = "orbit",
  powered = true;
let renderer: THREE.WebGLRenderer | WebGPURenderer,
  composer: { render: () => void; setSize: (w: number, h: number) => void },
  bloom: UnrealBloomPass,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  group: THREE.Group,
  lights: THREE.Group,
  wallMesh: THREE.Mesh;
let observer: ResizeObserver;
const preferences = readPreferences();
let gpu: WebGPURenderer | undefined,
  gpuPost: ReturnType<typeof import("./gpu-renderer").gpuPipeline> | undefined,
  gpuWall: import("./wall-light-gpu").GPUWallLight | undefined;
let initializing: Promise<void> | undefined;
const rendererSelect = el<HTMLSelectElement>("renderer-preference"),
  qualitySelect = el<HTMLSelectElement>("render-quality");
rendererSelect.value = preferences.renderer;
qualitySelect.value = preferences.quality;
rendererSelect.onchange = () => {
  preferences.renderer = rendererSelect.value as RendererPreference;
  writePreferences(preferences);
  el("renderer-status").textContent = "Preference saved. Reopen the page to switch renderer.";
};
qualitySelect.onchange = () => {
  preferences.quality = qualitySelect.value as Quality;
  writePreferences(preferences);
  if (renderer) {
    renderer.setPixelRatio(pixelRatio(preferences.quality));
    const b = el("render").getBoundingClientRect();
    if (b.width && b.height) {
      renderer.setSize(b.width, b.height);
      composer.setSize(b.width, b.height);
    }
  }
};
let studio: THREE.HemisphereLight, key: THREE.DirectionalLight, fill: THREE.DirectionalLight;
let mounts: THREE.Group;
const lightPool: THREE.PointLight[] = [];
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const brush = { color: "#ff58ad", radius: 0.025, emission: 2, depth: 0, smoothing: 0.1 };
const selectionId = (t: Tube) => t.groupId ?? t.id;
const current = () => project.tubes.find((t) => selectionId(t) === selected);
const selectedTubes = () => project.tubes.filter((t) => selectionId(t) === selected);
const sceneControls = ["gap", "spill", "bloom", "room", "exposure"] as const;
let shaping = localStorage.getItem("neon-view") === "shape";
let textAnchor: Point = [0, 0];
function beginText(p: Point) {
  textAnchor = p;
  input("sign-text").value = "";
  el("text-error").textContent = "";
  textDialog.showModal();
  input("sign-text").focus();
}
const draft = draftEditor(document.querySelector<SVGSVGElement>("#draft")!, {
  tubes: () => project.tubes,
  selected: () => selected,
  mode: () => mode,
  select: (id) => {
    selected = id;
    edits[cursor].selection = id;
    sync();
  },
  draw: (p) => {
    const t = { ...tube("Freehand tube", [p, [p[0] + 0.001, p[1]]]), ...brush };
    project.tubes.push(t);
    selected = t.id;
    return t;
  },
  text: beginText,
  changed: () => rebuild(),
  finish: () => {
    sync();
    recordEdit();
  },
});
function matchDraftFraming() {
  if (!camera || !shaping) return;
  const stage = el("viewport");
  if (!stage.clientHeight) return;
  // Match the perspective scale at the orbit target on the front drafting plane.
  const distance = camera.position.distanceTo(controls.target);
  const height = (2 * distance * Math.tan((camera.fov * Math.PI) / 360)) / camera.zoom;
  const width = (height * stage.clientWidth) / stage.clientHeight;
  el("draft").setAttribute(
    "viewBox",
    [controls.target.x - width / 2, -controls.target.y - height / 2, width, height].join(" "),
  );
}
const axes = [
  { id: "x", direction: new THREE.Vector3(1, 0, 0) },
  { id: "y", direction: new THREE.Vector3(0, 1, 0) },
  { id: "z", direction: new THREE.Vector3(0, 0, 1) },
];
function aim(direction: THREE.Vector3) {
  const distance = camera.position.distanceTo(controls.target);
  camera.position.copy(controls.target).addScaledVector(direction, distance);
  controls.update();
}
for (const { id, direction } of axes) {
  el("axis-" + id).onclick = () => {
    const current = camera.position.clone().sub(controls.target).normalize();
    aim(direction.clone().multiplyScalar(current.dot(direction) > 0.999 ? -1 : 1));
  };
}
el("angled").onclick = () => aim(new THREE.Vector3(0.65, 0.42, 1).normalize());
const compass = el("compass");
let compassGesture: {
  id: number;
  x: number;
  y: number;
  yaw: number;
  pitch: number;
  dragging: boolean;
} | null = null;
let suppressCompassClick = false;
compass.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || !event.isPrimary || compassGesture) return;
  suppressCompassClick = false;
  const target = event.target as Element;
  const offset = camera.position.clone().sub(controls.target).normalize();
  compassGesture = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    yaw: Math.atan2(offset.x, offset.z),
    pitch: Math.acos(clamp(offset.y, -1, 1)),
    dragging: false,
  };
  // Keep a stationary tap targeted at its axis even if a later drag leaves the widget.
  (target.closest("button") ?? compass).setPointerCapture(event.pointerId);
});
compass.addEventListener("pointermove", (event) => {
  const gesture = compassGesture;
  if (!gesture || gesture.id !== event.pointerId) return;
  const dx = event.clientX - gesture.x,
    dy = event.clientY - gesture.y;
  if (!gesture.dragging && Math.hypot(dx, dy) < 4) return;
  gesture.dragging = true;
  compass.classList.add("dragging");
  const radiansPerPixel = Math.PI / 180;
  const yaw = gesture.yaw - dx * radiansPerPixel;
  const pitch = clamp(gesture.pitch - dy * radiansPerPixel, 0.00001, Math.PI - 0.00001);
  aim(
    new THREE.Vector3(
      Math.sin(pitch) * Math.sin(yaw),
      Math.cos(pitch),
      Math.sin(pitch) * Math.cos(yaw),
    ),
  );
});
function finishCompassGesture(event: PointerEvent) {
  if (compassGesture?.id !== event.pointerId) return;
  suppressCompassClick = compassGesture.dragging;
  compassGesture = null;
  compass.classList.remove("dragging");
}
for (const name of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
  compass.addEventListener(name, finishCompassGesture);
}
compass.addEventListener(
  "click",
  (event) => {
    if (suppressCompassClick && event.detail > 0) {
      event.stopPropagation();
      event.preventDefault();
      suppressCompassClick = false;
    }
  },
  true,
);
const inverseRotation = new THREE.Quaternion(),
  axisProjection = new THREE.Vector3();
function updateCompass() {
  inverseRotation.copy(camera.quaternion).invert();
  for (const { id, direction } of axes) {
    axisProjection.copy(direction).applyQuaternion(inverseRotation);
    const x = 27 * axisProjection.x,
      y = -27 * axisProjection.y;
    const button = el("axis-" + id);
    button.style.transform = "translate(" + x + "px," + y + "px)";
    button.setAttribute("aria-pressed", String(Math.abs(axisProjection.z) > 0.999));
    el("arm-" + id).setAttribute("x2", String(x));
    el("arm-" + id).setAttribute("y2", String(y));
  }
}
function setView(shape: boolean) {
  shaping = shape;
  matchDraftFraming();
  localStorage.setItem("neon-view", shape ? "shape" : "light");
  el("viewport").classList.toggle("shape", shape);
  el("lit").setAttribute("aria-pressed", String(!shape));
  el("shape").setAttribute("aria-pressed", String(shape));
  if (shape && mode === "orbit") setMode("select");
  if (!shape && mode === "select" && !selected) setMode("orbit");
  sync();
}
el("lit").onclick = () => setView(false);
el("shape").onclick = () => setView(true);
function values() {
  for (const output of Array.from(document.querySelectorAll<HTMLOutputElement>("output[for]"))) {
    output.value = input(output.htmlFor.value).value;
  }
}
document.addEventListener("input", values);
function editorState() {
  return {
    project: structuredClone(project),
    brush: { ...brush },
    powered,
    settings: sceneControls.map((id) => input(id).value),
  };
}
type HistoryEntry = { state: ReturnType<typeof editorState>; selection: string | null };
const edits: HistoryEntry[] = [];
let cursor = -1;
function updateHistoryButtons() {
  el<HTMLButtonElement>("undo").disabled = cursor <= 0;
  el<HTMLButtonElement>("redo").disabled = cursor + 1 >= edits.length;
}
function recordEdit() {
  const state = editorState();
  if (cursor >= 0 && JSON.stringify(state) === JSON.stringify(edits[cursor].state)) return;
  edits.splice(cursor + 1);
  edits.push({ state, selection: selected });
  if (edits.length > 41) edits.shift();
  cursor = edits.length - 1;
  updateHistoryButtons();
}
function stepHistory(direction: number) {
  const next = cursor + direction;
  if (next < 0 || next >= edits.length) return;
  cursor = next;
  const { state, selection } = edits[cursor];
  project = structuredClone(state.project);
  selected = selection;
  Object.assign(brush, state.brush);
  powered = state.powered;
  el("power").setAttribute("aria-pressed", String(powered));
  sceneControls.forEach((id, i) => (input(id).value = state.settings[i]));
  sync();
  rebuild();
  updateHistoryButtons();
}
function dispose(g: THREE.Group) {
  for (const child of [...g.children]) {
    child.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach((m) => m.dispose());
      }
    });
    g.remove(child);
  }
}
const selectionFrame = el("selection-frame");
const minimum = new THREE.Vector3(),
  maximum = new THREE.Vector3(),
  projected = new THREE.Vector3();
let hasFrame = false;
function refreshSelection() {
  hasFrame = false;
  if (selected && group && mode === "select") {
    minimum.setScalar(Infinity);
    maximum.setScalar(-Infinity);
    for (const mesh of group.children) {
      if (!(mesh instanceof THREE.Mesh) || mesh.userData.id !== selected) continue;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const box = mesh.geometry.boundingBox;
      minimum.min(projected.copy(box.min).add(mesh.position));
      maximum.max(projected.copy(box.max).add(mesh.position));
      hasFrame = true;
    }
  }
  selectionFrame.hidden = !hasFrame;
}
function positionSelection() {
  if (!hasFrame || shaping) return;
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const x of [minimum.x, maximum.x])
    for (const y of [minimum.y, maximum.y])
      for (const z of [minimum.z, maximum.z]) {
        projected.set(x, y, z).project(camera);
        const px = ((1 + projected.x) * renderer.domElement.clientWidth) / 2;
        const py = ((1 - projected.y) * renderer.domElement.clientHeight) / 2;
        left = Math.min(left, px);
        right = Math.max(right, px);
        top = Math.min(top, py);
        bottom = Math.max(bottom, py);
      }
  const bar = el("object-bar");
  bar.style.left = clamp(right + 12, 10, el("viewport").clientWidth - bar.offsetWidth - 12) + "px";
  bar.style.top = clamp(top, 12, el("viewport").clientHeight - 115) + "px";
  Object.assign(selectionFrame.style, {
    left: left - 5 + "px",
    top: top - 5 + "px",
    width: right - left + 10 + "px",
    height: bottom - top + 10 + "px",
  });
}
function configureWallShadows() {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = gpu ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  if (renderer instanceof THREE.WebGLRenderer) renderer.shadowMap.autoUpdate = false;
  key.castShadow = true;
  const size = matchMedia("(pointer: coarse)").matches ? 512 : 1024;
  key.shadow.mapSize.set(size, size);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 14 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.0002;
  wallMesh.receiveShadow = true;
}
function rebuild() {
  if (shaping) draft.render();
  if (!group) return;
  dispose(group);
  dispose(mounts);
  for (const light of lightPool) light.intensity = 0;
  const paths = project.tubes.filter((t) => t.points.length > 1).map(tubePath);
  for (const { t, c: path, closed, segments } of paths) {
    const shell = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("white").lerp(new THREE.Color(t.color), 0.16),
      transmission: 0.95,
      thickness: t.radius * 0.65,
      ior: 1.46,
      roughness: 0.085,
      envMapIntensity: 1.25,
    });
    const addTube = (radius: number, material: THREE.Material, castsShadow: boolean) => {
      const mesh = new THREE.Mesh(
        new THREE.TubeGeometry(path, segments, radius, 24, closed),
        material,
      );
      mesh.userData.id = selectionId(t);
      mesh.castShadow = castsShadow;
      group.add(mesh);
      if (closed) return;
      for (const u of [0, 1]) {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 10), material);
        cap.position.copy(path.getPoint(u));
        cap.userData.id = selectionId(t);
        cap.castShadow = castsShadow;
        group.add(cap);
      }
    };
    addTube(t.radius, shell, true);
    if (powered && t.emission > 0) {
      const core = new THREE.MeshStandardMaterial({
        color: t.color,
        emissive: t.color,
        emissiveIntensity: t.emission * 1.3,
      });
      addTube(t.radius * 0.74, core, false);
    }
    if (project.wall !== "floating" && project.showMounts !== false) {
      const back = -num("gap");
      for (const p of bracketPositions(path, closed)) {
        const length = p.z - back;
        if (length <= 0.02) continue;
        const stem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.012, 0.012, length, 10),
          new THREE.MeshStandardMaterial({ color: "#36323b", metalness: 0.65, roughness: 0.45 }),
        );
        stem.rotation.x = Math.PI / 2;
        stem.position.set(p.x, p.y, back + length / 2);
        stem.castShadow = true;
        const foot = new THREE.Mesh(
          new THREE.CylinderGeometry(0.027, 0.027, 0.015, 12),
          new THREE.MeshStandardMaterial({ color: "#55515a", metalness: 0.5, roughness: 0.55 }),
        );
        foot.rotation.x = Math.PI / 2;
        foot.position.set(p.x, p.y, back + 0.008);
        foot.castShadow = true;
        mounts.add(stem, foot);
      }
    }
  }
  // Bound total light count for mobile. Distribute across all tubes, proportional to length.
  const total = paths.reduce((n, p) => n + p.c.getLength(), 0);
  if (powered && total > 0 && num("spill") > 0) {
    const budget = lightPool.length;
    for (let i = 0; i < budget; i++) {
      let d = ((i + 0.5) * total) / budget;
      for (const { t, c } of paths) {
        const len = c.getLength();
        if (d <= len) {
          const light = lightPool[i];
          light.color.set(t.color);
          light.intensity =
            ((t.emission * num("spill") * total) / budget) * 0.055 * (t.radius / 0.025);
          light.position.copy(c.getPointAt(Math.min(1, d / len)));
          break;
        }
        d -= len;
      }
    }
  }
  wallMesh.visible = project.wall !== "floating";
  if (renderer instanceof THREE.WebGLRenderer) renderer.shadowMap.needsUpdate = wallMesh.visible;
  wallMesh.position.z = -num("gap");
  if (project.wall !== "floating") {
    const wall = wallMaterials[project.wall];
    wallMesh.material = wall.faces;
    wall.front.lightMapIntensity = powered ? num("spill") : 0;
    if (gpu && gpuWall) gpuWall.update(gpu, paths, num("gap"));
    else wallLight.update(renderer as THREE.WebGLRenderer, paths, num("gap"));
    if (renderer instanceof THREE.WebGLRenderer) renderer.shadowMap.needsUpdate = true;
  }
  if (gpuPost) gpuPost.setBloom(num("bloom"));
  else bloom.strength = num("bloom");
  studio.intensity = num("room");
  key.intensity = num("room") * 2;
  fill.intensity = num("room");
  scene.environmentIntensity = num("room") * 0.85;
  renderer.toneMappingExposure = num("exposure");
  refreshSelection();
}
const wallLight = new WallLight();
function makeWall(surface: "brick" | "concrete") {
  const loader = new THREE.TextureLoader();
  function map(kind: string) {
    const texture = loader.load(
      import.meta.env.BASE_URL + "materials/" + surface + "-" + kind + ".jpg",
    );
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2.4, 1.6);
    texture.anisotropy = 4;
    if (kind === "color") texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }
  return new THREE.MeshStandardMaterial({
    map: map("color"),
    normalMap: map("normal"),
    roughnessMap: map("roughness"),
    ...(surface === "brick"
      ? {
          displacementMap: map("height"),
          displacementScale: 0.032,
          displacementBias: -0.018,
          aoMap: map("occlusion"),
          aoMapIntensity: 0.75,
        }
      : {}),
    normalScale: new THREE.Vector2(0.8, 0.8),
    lightMap: wallLight.texture,
  });
}
const wallMaterials = {
  brick: wallFaces(makeWall("brick")),
  concrete: wallFaces(makeWall("concrete")),
};
async function init() {
  let gpuModule: typeof import("./gpu-renderer") | undefined;
  if (preferences.renderer !== "webgl" && "gpu" in navigator) {
    try {
      gpuModule = await import("./gpu-renderer");
      gpu = await gpuModule.createGPU();
      const { GPUWallLight } = await import("./wall-light-gpu");
      gpuWall = new GPUWallLight();
    } catch (error) {
      console.warn("WebGPU initialization failed; using WebGL", error);
      gpu?.dispose();
      gpu = undefined;
      gpuWall = undefined;
    }
  }
  renderer = gpu ?? new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  el("renderer-status").textContent = gpu
    ? "Active: WebGPU"
    : preferences.renderer === "webgl"
      ? "Active: WebGL 2"
      : "Active: WebGL 2 (WebGPU unavailable)";
  if (gpuWall) {
    for (const wall of Object.values(wallMaterials)) {
      wall.front.lightMap = gpuWall.texture;
      wall.front.needsUpdate = true;
    }
  }
  renderer.setPixelRatio(pixelRatio(preferences.quality));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  scene = new THREE.Scene();
  scene.background = new THREE.Color("#09090f");
  camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100);
  camera.position.set(0, 0, 5.8);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.mouseButtons = {
    LEFT: THREE.MOUSE.ROTATE,
    MIDDLE: THREE.MOUSE.DOLLY,
    RIGHT: THREE.MOUSE.PAN,
  };
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  controls.minDistance = 2;
  controls.maxDistance = 30;
  studio = new THREE.HemisphereLight("#cbd8ff", "#302030", 0.22);
  key = new THREE.DirectionalLight("#e5ecff", 0.44);
  key.position.set(-3, 4, 5);
  fill = new THREE.DirectionalLight("#d6c6ff", 0.22);
  fill.position.set(4, -1, 2);
  scene.add(studio, key, fill);
  if (gpu && gpuModule) {
    scene.environment = gpuModule.gpuEnvironment(gpu);
  } else {
    const pmrem = new THREE.PMREMGenerator(renderer as THREE.WebGLRenderer);
    const room = new RoomEnvironment();
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 5, 0.12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 8, 8) }),
    );
    strip.position.set(-2, 1, 2);
    strip.rotation.z = -0.35;
    room.add(strip);
    scene.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
  }
  group = new THREE.Group();
  lights = new THREE.Group();
  mounts = new THREE.Group();
  scene.add(group, lights, mounts);
  for (let i = 0; i < (matchMedia("(pointer: coarse)").matches ? 6 : 12); i++) {
    const light = new THREE.PointLight("#ffffff", 0, 2, 2);
    lightPool.push(light);
    lights.add(light);
  }
  wallMesh = new THREE.Mesh(wallGeometry(), wallMaterials.brick.faces);
  configureWallShadows();
  scene.add(wallMesh);
  el("render").append(renderer.domElement);
  if (gpu && gpuModule) {
    gpuPost = gpuModule.gpuPipeline(gpu, scene, camera);
    composer = gpuPost;
  } else {
    const pipeline = new EffectComposer(renderer as THREE.WebGLRenderer);
    pipeline.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.45, 0.5, 0.85);
    pipeline.addPass(bloom);
    pipeline.addPass(new OutputPass());
    composer = pipeline;
  }
  observer = new ResizeObserver(() => {
    const b = el("render").getBoundingClientRect();
    if (b.width && b.height) {
      renderer.setSize(b.width, b.height);
      composer.setSize(b.width, b.height);
      camera.aspect = b.width / b.height;
      camera.updateProjectionMatrix();
      matchDraftFraming();
    }
  });
  observer.observe(el("render"));
  observer.observe(el("viewport"));
  controls.addEventListener("change", () => {
    updateCompass();
    matchDraftFraming();
  });
  updateCompass();
  bindPointer();
  renderer.setAnimationLoop(() => {
    if (el("editor").hidden) return;
    controls.update();
    positionSelection();
    composer.render();
  });
}
function sync() {
  if (shaping) draft.render();
  el("object-bar").hidden = !selected && mode !== "draw";
  if (shaping || !selected) {
    el("object-bar").style.left = "";
    el("object-bar").style.top = "";
  }
  refreshSelection();
  input("show-mounts").checked = project.showMounts !== false;
  input("show-mounts").disabled = project.wall === "floating";
  el("title").textContent = project.name;
  const t = current();
  el("selection").textContent = t ? t.name : "Brush";
  const v = t || brush;
  el("smoothing-label").hidden = !!t && t.smoothing === undefined && t.name !== "Freehand tube";
  const smoothing = el<HTMLSelectElement>("smoothing");
  smoothing.selectedIndex = (v.smoothing ?? 0) === 0 ? 0 : v.smoothing === 0.1 ? 1 : 2;
  input("color").value = v.color;
  input("diam").value = String(v.radius);
  input("emit").value = String(v.emission);
  input("depth").value = String(v.depth);
  el<HTMLSelectElement>("wall").value = project.wall;
  el("layers").replaceChildren();
  const listed = new Set<string>();
  for (const t of project.tubes) {
    const id = selectionId(t);
    if (listed.has(id)) continue;
    listed.add(id);
    const b = document.createElement("button");
    b.textContent = "∿ " + t.name;
    b.style.color = t.color;
    b.setAttribute("aria-pressed", String(id === selected));
    b.onclick = () => {
      selected = id;
      edits[cursor].selection = selected;
      setMode("select");
      sync();
    };
    el("layers").append(b);
  }
  el<HTMLButtonElement>("delete").disabled = !t;
  el<HTMLButtonElement>("duplicate").disabled = !t;
  values();
}
function setMode(m: string) {
  mode = m;
  el("viewport").dataset.mode = m;
  if (renderer) renderer.domElement.style.cursor = "";
  refreshSelection();
  if (controls) controls.enabled = m === "orbit";
  el("text-tool").setAttribute("aria-pressed", String(m === "text"));
  el("status").textContent = m === "text" ? "Click to place text" : "";
  for (const k of ["select", "draw", "orbit"]) el(k).setAttribute("aria-pressed", String(k === m));
  if (m === "draw") {
    selected = null;
    aim(new THREE.Vector3(0, 0, 1));
  }
  sync();
}
function resetView() {
  // Finish any damped orbit movement before restoring the starting frame.
  const damping = controls.enableDamping;
  controls.enableDamping = false;
  controls.update();
  controls.enableDamping = damping;
  const stage = el("viewport");
  const aspect = stage.clientWidth / Math.max(1, stage.clientHeight);
  controls.target.set(0, 0, 0);
  camera.position.set(0, 0, Math.max(5.8, 5.2 / Math.max(0.4, aspect)));
  controls.update();
  matchDraftFraming();
}
async function open(p: Project) {
  project = p;
  selected = null;
  edits.length = 0;
  cursor = -1;
  powered = true;
  el("power").setAttribute("aria-pressed", "true");
  el("home").hidden = true;
  el("editor").hidden = false;
  recordEdit();
  el("back").hidden = false;
  document.body.classList.add("editing");
  setView(shaping);
  try {
    if (!initializing) initializing = init();
    await initializing;
    resetView();
    setMode(shaping ? "select" : "orbit");
    sync();
    rebuild();
  } catch (e) {
    el("status").textContent = "3D renderer unavailable: " + String(e);
  }
}
for (const preset of presets) {
  const p = preset.create(),
    b = document.createElement("button"),
    svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "-1.8 -1.45 3.6 2.9");
  for (const t of p.tubes) {
    const path = document.createElementNS(svg.namespaceURI, "polyline");
    path.setAttribute("points", t.points.map(([x, y]) => x + "," + -y).join(" "));
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", t.color);
    path.setAttribute("stroke-width", ".045");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.append(path);
  }
  const title = document.createElement("strong");
  title.textContent = preset.name;
  const desc = document.createElement("small");
  desc.textContent = preset.description;
  b.append(svg, title, desc);
  b.onclick = () => open(preset.create());
  el("gallery").append(b);
}
el("back").onclick = () => {
  document.body.classList.remove("editing");
  el("title").textContent = "Gallery";
  el("home").hidden = false;
  el("editor").hidden = true;
  el("back").hidden = true;
};
for (const k of ["select", "draw", "orbit"]) el(k).onclick = () => setMode(k);
el("reset-view").onclick = resetView;
el("power").onclick = () => {
  powered = !powered;
  el("power").setAttribute("aria-pressed", String(powered));
  rebuild();
  recordEdit();
};
for (const [id, key] of [
  ["color", "color"],
  ["diam", "radius"],
  ["emit", "emission"],
  ["depth", "depth"],
] as const) {
  input(id).oninput = () => {
    for (const target of selected ? selectedTubes() : [brush]) {
      if (key === "color") target.color = input(id).value;
      else target[key] = num(id);
    }
    rebuild();
  };
  input(id).onchange = () => {
    sync();
    recordEdit();
  };
}
el<HTMLSelectElement>("smoothing").onchange = () => {
  const width = num("smoothing");
  const t = current();
  if (t) t.smoothing = width;
  if (!t || mode === "draw") brush.smoothing = width;
  rebuild();
  recordEdit();
};
el<HTMLSelectElement>("wall").onchange = () => {
  project.wall = el<HTMLSelectElement>("wall").value as Project["wall"];
  sync();
  rebuild();
  recordEdit();
};
for (const id of sceneControls) {
  input(id).oninput = rebuild;
  input(id).onchange = recordEdit;
}
input("show-mounts").onchange = () => {
  project.showMounts = input("show-mounts").checked;
  rebuild();
  recordEdit();
};
const textDialog = el<HTMLDialogElement>("text-dialog");
el("text-tool").onclick = () => setMode("text");
el("cancel-text").onclick = () => textDialog.close();
el("text-form").onsubmit = async (event) => {
  event.preventDefault();
  const value = input("sign-text").value.trim();
  if (!value) {
    el("text-error").textContent = "Enter a letter or number to add.";
    return;
  }
  try {
    const { lettering } = await import("./lettering");
    if (!textDialog.open) return;
    const tubes = lettering(value, brush);
    if (!tubes.length) {
      el("text-error").textContent = "Enter visible characters.";
      return;
    }
    for (const t of tubes)
      t.points = t.points.map(([x, y]) => [x + textAnchor[0], y + textAnchor[1]]);
    project.tubes.push(...tubes);
    selected = selectionId(tubes[0]);
    setMode("select");
    rebuild();
    sync();
    recordEdit();
    textDialog.close();
  } catch (error) {
    el("text-error").textContent =
      error instanceof Error ? error.message : "Could not load lettering.";
  }
};
el("delete").onclick = () => {
  if (!current()) return;
  project.tubes = project.tubes.filter((t) => selectionId(t) !== selected);
  selected = null;
  sync();
  rebuild();
  recordEdit();
};
el("duplicate").onclick = () => {
  const members = selectedTubes();
  if (!members.length) return;
  const groupId = members[0].groupId ? crypto.randomUUID() : undefined;
  const copies = members.map(
    (t): Tube => ({
      ...structuredClone(t),
      id: crypto.randomUUID(),
      groupId,
      points: t.points.map(([x, y]) => [x + 0.15, y - 0.15]),
    }),
  );
  project.tubes.push(...copies);
  selected = selectionId(copies[0]);
  sync();
  rebuild();
  recordEdit();
};
el("undo").onclick = () => stepHistory(-1);
el("redo").onclick = () => stepHistory(1);
document.addEventListener("keydown", (event) => {
  if (el("editor").hidden || event.defaultPrevented || event.isComposing || event.altKey) return;
  if (!event.metaKey && !event.ctrlKey) return;
  const target = event.target;
  if (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest("textarea,input:not([type=range]):not([type=color])"))
  )
    return;
  const key = event.key.toLowerCase();
  const redo = (key === "z" && event.shiftKey) || (key === "y" && event.ctrlKey && !event.shiftKey);
  if (key !== "z" && !redo) return;
  event.preventDefault();
  stepHistory(redo ? 1 : -1);
});
function cameraDistance() {
  return camera.position.distanceTo(controls.target);
}
function setCameraDistance(distance: number) {
  const offset = camera.position.clone().sub(controls.target).normalize();
  camera.position
    .copy(controls.target)
    .addScaledVector(offset, clamp(distance, controls.minDistance, controls.maxDistance));
  controls.update();
  matchDraftFraming();
}
el("zoom-in").onclick = () => setCameraDistance(cameraDistance() / 1.25);
el("zoom-out").onclick = () => setCameraDistance(cameraDistance() * 1.25);
function bindPointer() {
  const c = renderer.domElement,
    ray = new THREE.Raycaster(),
    plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  let active: Tube | null = null;
  let start: THREE.Vector3 | null = null;
  let originals: { tube: Tube; points: Point[] }[] = [];
  c.ondblclick = () => {
    if (mode === "select" && current()?.smoothing !== undefined) setView(true);
  };
  function cast(e: PointerEvent) {
    const b = c.getBoundingClientRect();
    ray.setFromCamera(
      new THREE.Vector2(
        ((e.clientX - b.left) / b.width) * 2 - 1,
        1 - ((e.clientY - b.top) / b.height) * 2,
      ),
      camera,
    );
    return ray;
  }
  function point(e: PointerEvent, z = 0) {
    plane.constant = -z;
    return cast(e).ray.intersectPlane(plane, new THREE.Vector3());
  }
  const draftSurface = document.querySelector<SVGSVGElement>("#draft")!;
  for (const surface of [c, draftSurface]) {
    bindZoom(surface, {
      distance: cameraDistance,
      setDistance: setCameraDistance,
      nativeOrbit: () => surface === c && mode === "orbit",
      placingText: () => mode === "text",
      placeText: (e) => {
        if (surface === draftSurface) {
          beginText(draft.point(e));
          return;
        }
        const p = point(e);
        if (p) beginText([p.x, p.y]);
      },
      rollback: () => {
        const saved = structuredClone(project),
          selection = selected,
          historySelection = edits[cursor]?.selection;
        return () => {
          active = null;
          start = null;
          originals = [];
          draft.cancel();
          project = saved;
          selected = selection;
          if (edits[cursor]) edits[cursor].selection = historySelection ?? null;
          c.style.cursor = "";
          sync();
          rebuild();
        };
      },
    });
  }
  c.addEventListener("pointerdown", (e) => {
    if (mode === "orbit" || e.button !== 0 || !e.isPrimary) return;
    const p = point(e);
    if (!p) return;
    if (mode === "text") {
      beginText([p.x, p.y]);
      return;
    }
    c.setPointerCapture(e.pointerId);
    if (mode === "draw") {
      active = {
        ...tube("Freehand tube", [
          [p.x, p.y],
          [p.x + 0.001, p.y],
        ]),
        ...brush,
      };
      project.tubes.push(active);
      selected = active.id;
      rebuild();
    } else {
      const hit = cast(e).intersectObjects(group.children)[0];
      selected = hit?.object.userData.id || null;
      edits[cursor].selection = selected;
      active = current() || null;
      if (active) {
        start = point(e, active.depth);
        originals = selectedTubes().map((tube) => ({ tube, points: tube.points }));
      }
      sync();
    }
  });
  c.addEventListener("pointermove", (e) => {
    if (!active) {
      if (mode === "select")
        c.style.cursor = cast(e).intersectObjects(group.children).length ? "grab" : "";
      return;
    }
    if (mode === "select") c.style.cursor = "grabbing";
    const p = point(e, active.depth);
    if (!p) return;
    if (mode === "draw") {
      const last = active.points.at(-1)!;
      if (Math.hypot(p.x - last[0], p.y - last[1]) < 0.025) return;
      if (
        active.points.length === 2 &&
        Math.hypot(last[0] - active.points[0][0], last[1] - active.points[0][1]) < 0.002
      )
        active.points.pop();
      active.points.push([p.x, p.y]);
    } else if (start) {
      const dx = p.x - start.x,
        dy = p.y - start.y;
      for (const { tube, points } of originals)
        tube.points = points.map(([x, y]) => [x + dx, y + dy]);
    }
    rebuild();
  });
  const finish = () => {
    c.style.cursor = mode === "select" && active ? "grab" : "";
    if (active) recordEdit();
    active = null;
    start = null;
    originals = [];
    sync();
  };
  c.addEventListener("pointerup", finish);
  c.addEventListener("pointercancel", finish);
}
function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
el("png").onclick = () => {
  const size = renderer.getSize(new THREE.Vector2());
  function resize(width: number, height: number) {
    renderer.setSize(width, height);
    composer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  try {
    if (shaping) resize(el("viewport").clientWidth, el("viewport").clientHeight);
    composer.render();
    renderer.domElement.toBlob((blob) => {
      if (blob) save(blob, "neon.png");
    });
  } finally {
    if (shaping) resize(size.x, size.y);
  }
};
el("json").onclick = () =>
  save(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }), "neon.json");
el("glb").onclick = () => {
  new GLTFExporter().parse(
    group,
    (r) => {
      if (r instanceof ArrayBuffer) save(new Blob([r], { type: "model/gltf-binary" }), "neon.glb");
    },
    (e) => {
      el("status").textContent = String(e);
    },
    { binary: true },
  );
};
