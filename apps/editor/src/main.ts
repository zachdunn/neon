import {
  listDrafts,
  readDraft,
  saveDraft,
  deleteDraft,
  savePreview,
  readPreviews,
  type Draft,
  type DraftState,
  type Preview,
} from './local-draft';
import {
  signArt,
  clipArt,
  starterClip,
  wallBackground,
  playOnAttention,
  playWhenVisible,
  edited,
  type SignArt,
} from './gallery-art';
import {
  svgTubes,
  blankProject,
  presets,
  displayTubes,
  selectionId,
  offsetGeometry,
  tube,
  tubePath,
  lettering,
  letterLayout,
  animator,
  animates,
  defaultAnimation,
  animationPresets,
  animationLimits,
  tubeStyles,
  applyTubeStyle,
  matchingTubeStyle,
  scenePresets,
  matchingScene,
  type ScenePreset,
  defaultLighting,
  type Lighting,
  type Starter,
  type Animation,
  type AnimationPreset,
  type Animator,
  type Project,
  type Point,
  type Tube,
  type LetterStyle,
} from '@neon-signs/sign';
import { plantFronds } from './plant-fronds';
import { htmlInCanvas } from './html-surface';
import { InlineText } from './inline-text';
import { materialUrl, surfaces, type WallFinish } from './surfaces';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { bracketPositions } from './bracket-placement';
import { wallGeometry, wallFaces } from './wall';
import { WallLight } from './wall-light';
import { workspace, frameStyle } from './workspace';
import { bindZoom } from './zoom';
import { renderLayers } from './layers';
import { crossingObjects } from './marquee';
import { bindMultiSelect } from './multi-select';
import { draftHit } from './draft-hit';
import { draftEditor } from './draft';
import { registerWebMcp } from './webmcp';
import { routeSlug, routeUrl, upgradeHashRoute } from './routes';
import './style.css';
const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = workspace;
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => el<HTMLInputElement>(id);
const num = (id: string) => Number(input(id).value);
/** The checked value of a group of radio tiles. */
const choice = (name: string) =>
  document.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value ?? '';
const setChoice = (name: string, value: string) => {
  const option = document.querySelector<HTMLInputElement>(
    `input[name="${name}"][value="${value}"]`,
  );
  if (option) option.checked = true;
};
/** The scene preset last matched, so edits can be reset to it. */
let lastScene: ScenePreset | undefined;
/** Which pane the side panel shows, and whether Scene was asked for over a selection. */
let lastPaneKey = '',
  sceneOverride = false,
  objectPaneShown = false;
let project: Project = presets[0].create(),
  selected: string | null = null,
  mode = 'orbit',
  powered = true;
let renderer: THREE.WebGLRenderer,
  composer: EffectComposer,
  bloom: UnrealBloomPass,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  group: THREE.Group,
  lights: THREE.Group,
  wallMesh: THREE.Mesh;
let billboardFrame: THREE.Group | undefined;
let foliage: THREE.Group | undefined;
let observer: ResizeObserver;
let studio: THREE.HemisphereLight, key: THREE.DirectionalLight, fill: THREE.DirectionalLight;
let mounts: THREE.Group;
const lightPool: THREE.PointLight[] = [];
// What an animation dims each frame, recorded by rebuild() at full power.
type ChaseUniforms = {
  chaseOn: { value: number };
  chasePhase: { value: number };
  chaseBands: { value: number };
  chaseCycles: { value: number };
  chaseDark: { value: number };
};
const glow: {
  id: string;
  material: THREE.MeshStandardMaterial;
  base: number;
  chase?: ChaseUniforms;
}[] = [];
const spill: { id: string; light: THREE.PointLight; base: number }[] = [];
let animate: Animator | null = null;
let levelsApplied = false,
  exporting = false;
let previewPlaying = !matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const defaultBrush = { color: '#ff58ad', radius: 0.025, emission: 2, depth: 0, smoothing: 0.1 };
const brush = { ...defaultBrush };
const multiIds = new Set<string>();
// A Shape canvas hit identifies an SVG part. Layers and Light select a group.
const matchesSelection = (t: Tube) => t.id === selected || selectionId(t) === selected;
const current = () => project.tubes.find(matchesSelection);
const selectedGroupId = () => {
  const t = current();
  return t ? selectionId(t) : selected;
};
/** Every tube the object settings act on: the selected object, or all of a multi-selection. */
function selectedTubes() {
  if (multiIds.size) return project.tubes.filter((t) => multiIds.has(selectionId(t)));
  const id = selectedGroupId();
  return project.tubes.filter((t) => selectionId(t) === id);
}
const sceneControls = ['gap', 'spill', 'bloom', 'room', 'exposure'] as const;
let shaping = localStorage.getItem('neon-view') === 'shape';
let textAnchor: Point = [0, 0];
// Where the browser can draw live DOM into WebGL, sign text is typed and
// retyped right on the tubes.
let inlineText: InlineText | null = null;
let textStyle: LetterStyle = 'evening';
let textEdit: {
  /** The tubes the edit replaced, put back if it is cancelled. */
  originals: Tube[];
  index: number;
  /** The tubes that show the text right now. */
  ids: string[];
  template: Tube;
  groupId: string;
  groups: string[];
  center: Point;
  scale: number;
} | null = null;
function setupInlineText() {
  if (!htmlInCanvas || new URLSearchParams(location.search).has('classic-text')) return;
  inlineText = new InlineText(renderer, scene, {
    change(text, style) {
      const edit = textEdit;
      if (!edit) return '';
      textStyle = style;
      const showing = new Set(edit.ids);
      project.tubes = project.tubes.filter((t) => !showing.has(t.id));
      let tubes: Tube[] = [];
      let error = '';
      try {
        tubes = lettering(text, edit.template, style, { gaps: true, trim: false });
      } catch (e) {
        error = e instanceof Error ? e.message : 'Unable to letter this text.';
      }
      const { template, center, scale } = edit;
      const textGroup = { id: edit.groupId, label: text.trim(), style };
      for (const t of tubes) {
        t.points = t.points.map(([x, y]): Point => [center[0] + x * scale, center[1] + y * scale]);
        t.groups = [...edit.groups];
        t.textGroup = textGroup;
        if (edit.originals.length) t.radius = template.radius;
        if (template.effect) t.effect = template.effect;
        if (template.bend) t.bend = template.bend;
      }
      project.tubes.splice(Math.min(edit.index, project.tubes.length), 0, ...tubes);
      edit.ids = tubes.map((t) => t.id);
      rebuild();
      return error;
    },
    finish(commit) {
      const edit = textEdit;
      textEdit = null;
      if (!edit) return;
      if (!commit) {
        const showing = new Set(edit.ids);
        project.tubes = project.tubes.filter((t) => !showing.has(t.id));
        project.tubes.splice(Math.min(edit.index, project.tubes.length), 0, ...edit.originals);
        if (edit.originals.length) selected = selectionId(edit.originals[0]);
        rebuild();
        sync();
        return;
      }
      const first = project.tubes.find((t) => t.id === edit.ids[0]);
      multiIds.clear();
      selected = first ? selectionId(first) : null;
      if (mode !== 'select') setMode('select');
      rebuild();
      sync();
      // Retyping text to nothing deletes it; a new text left empty changes nothing.
      if (first || edit.originals.length) recordEdit();
    },
  });
}
function startTextEdit(
  center: Point,
  scale: number,
  text: string,
  style: LetterStyle,
  originals: Tube[],
) {
  if (!inlineText) return;
  const first = originals[0];
  const index = first ? project.tubes.indexOf(first) : project.tubes.length;
  const replaced = new Set(originals.map((t) => t.id));
  project.tubes = project.tubes.filter((t) => !replaced.has(t.id));
  const groupId = first?.textGroup?.id ?? crypto.randomUUID();
  textEdit = {
    originals,
    index,
    ids: [],
    template: first ? { ...first } : { ...tube('Text', []), ...brush },
    groupId,
    groups: first?.groups ?? [groupId],
    center,
    scale,
  };
  multiIds.clear();
  selected = null;
  sync();
  const front = Math.max(
    0,
    ...project.tubes.map((t) => t.depth + t.radius),
    ...originals.map((t) => t.depth + t.radius),
  );
  inlineText.start({ center, scale, z: front + 0.06, text, style, color: textEdit.template.color });
}
/** The text object whose letters' box holds this point, topmost first. */
function textGroupAt(x: number, y: number) {
  const boxes = new Map<string, [number, number, number, number]>();
  for (const t of project.tubes) {
    const id = t.textGroup?.id;
    if (!id) continue;
    const box = boxes.get(id) ?? [Infinity, Infinity, -Infinity, -Infinity];
    for (const [px, py] of t.points) {
      box[0] = Math.min(box[0], px);
      box[1] = Math.min(box[1], py);
      box[2] = Math.max(box[2], px);
      box[3] = Math.max(box[3], py);
    }
    boxes.set(id, box);
  }
  const pad = 0.05;
  return [...boxes]
    .reverse()
    .find(([, [l, b, r, t]]) => x >= l - pad && x <= r + pad && y >= b - pad && y <= t + pad)?.[0];
}
/** Reopen a text object for typing, keeping its color, size, place and groups. */
function editTextGroup(id: string) {
  const originals = project.tubes.filter((t) => t.textGroup?.id === id);
  const first = originals[0];
  if (!inlineText || shaping || !first?.textGroup) return false;
  const closed = (t: Tube) => {
    const [a, b] = [t.points[0], t.points.at(-1)];
    return Boolean(a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6);
  };
  const style = first.textGroup.style ?? (originals.every(closed) ? 'outline' : 'evening');
  let left = Infinity,
    right = -Infinity,
    top = -Infinity,
    bottom = Infinity;
  for (const t of originals)
    for (const [x, y] of t.points) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.max(top, y);
      bottom = Math.min(bottom, y);
    }
  let scale = 1;
  try {
    const fresh = letterLayout(first.textGroup.label, style).contours.flatMap((c) => c.points);
    const width = Math.max(...fresh.map(([x]) => x)) - Math.min(...fresh.map(([x]) => x));
    if (width > 0 && right > left) scale = (right - left) / width;
  } catch {
    // Keep the stored size if this style can no longer letter the label.
  }
  startTextEdit(
    [(left + right) / 2, (top + bottom) / 2],
    scale,
    first.textGroup.label,
    style,
    originals,
  );
  return true;
}
function beginText(p: Point) {
  if (inlineText?.open) {
    inlineText.close(true);
    return;
  }
  textAnchor = p;
  if (inlineText && !shaping) {
    startTextEdit(p, 1, '', textStyle, []);
    return;
  }
  input('sign-text').value = '';
  el('text-error').textContent = '';
  textDialog.showModal();
  input('sign-text').focus();
  void previewLettering();
}
let drawingTubeId: string | null = null;
function beginStroke([x, y]: Point) {
  const stroke = {
    ...tube('Freehand tube', [
      [x, y],
      [x + 0.001, y],
    ]),
    ...brush,
  };
  project.tubes.push(stroke);
  drawingTubeId = selected = stroke.id;
  return stroke;
}
function finishStroke() {
  if (drawingTubeId === null) return;
  drawingTubeId = null;
  rebuild();
}
const draft = draftEditor(document.querySelector<SVGSVGElement>('#draft')!, {
  tubes: () => project.tubes,
  selected: () => selected,
  multi: () => multiIds,
  mode: () => mode,
  select: (id) => {
    selected = id;
    rememberSingle(id);
    sync();
  },
  draw: beginStroke,
  text: beginText,
  changed: () => rebuild(),
  finish: () => {
    finishStroke();
    sync();
    recordEdit();
  },
});
function matchDraftFraming() {
  if (!camera || !shaping) return;
  const stage = el('viewport');
  if (!stage.clientHeight) return;
  // Match the perspective scale at the orbit target on the front drafting plane.
  const distance = camera.position.distanceTo(controls.target);
  const height = (2 * distance * Math.tan((camera.fov * Math.PI) / 360)) / camera.zoom;
  const width = (height * stage.clientWidth) / stage.clientHeight;
  el('draft').setAttribute(
    'viewBox',
    [controls.target.x - width / 2, -controls.target.y - height / 2, width, height].join(' '),
  );
}
const axes = [
  { id: 'x', direction: new THREE.Vector3(1, 0, 0) },
  { id: 'y', direction: new THREE.Vector3(0, 1, 0) },
  { id: 'z', direction: new THREE.Vector3(0, 0, 1) },
];
function aim(direction: THREE.Vector3) {
  const distance = camera.position.distanceTo(controls.target);
  camera.position.copy(controls.target).addScaledVector(direction, distance);
  controls.update();
}
for (const { id, direction } of axes) {
  el('axis-' + id).onclick = () => {
    const current = camera.position.clone().sub(controls.target).normalize();
    aim(direction.clone().multiplyScalar(current.dot(direction) > 0.999 ? -1 : 1));
  };
}
el('angled').onclick = () => aim(new THREE.Vector3(0.65, 0.42, 1).normalize());
const compass = el('compass');
let compassGesture: {
  id: number;
  x: number;
  y: number;
  yaw: number;
  pitch: number;
  dragging: boolean;
} | null = null;
let suppressCompassClick = false;
compass.addEventListener('pointerdown', (event) => {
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
  (target.closest('button') ?? compass).setPointerCapture(event.pointerId);
});
compass.addEventListener('pointermove', (event) => {
  const gesture = compassGesture;
  if (!gesture || gesture.id !== event.pointerId) return;
  const dx = event.clientX - gesture.x,
    dy = event.clientY - gesture.y;
  if (!gesture.dragging && Math.hypot(dx, dy) < 4) return;
  gesture.dragging = true;
  compass.classList.add('dragging');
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
  compass.classList.remove('dragging');
}
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
  compass.addEventListener(name, finishCompassGesture);
}
compass.addEventListener(
  'click',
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
    const button = el('axis-' + id);
    button.style.transform = 'translate(' + x + 'px,' + y + 'px)';
    button.setAttribute('aria-pressed', String(Math.abs(axisProjection.z) > 0.999));
    el('arm-' + id).setAttribute('x2', String(x));
    el('arm-' + id).setAttribute('y2', String(y));
  }
}
function setView(shape: boolean) {
  if (!shape) selected = selectedGroupId();
  shaping = shape;
  matchDraftFraming();
  localStorage.setItem('neon-view', shape ? 'shape' : 'light');
  el('viewport').classList.toggle('shape', shape);
  el('lit').setAttribute('aria-pressed', String(!shape));
  el('shape').setAttribute('aria-pressed', String(shape));
  if (shape && mode === 'orbit') setMode('select');
  if (!shape && mode === 'select' && !selected && !multiIds.size) setMode('orbit');
  sync();
}
el('lit').onclick = () => setView(false);
el('shape').onclick = () => setView(true);
function values() {
  for (const output of Array.from(document.querySelectorAll<HTMLOutputElement>('output[for]'))) {
    output.value = input(output.htmlFor.value).value;
  }
}
document.addEventListener('input', values);
function editorState() {
  return {
    project: structuredClone(project),
    brush: { ...brush },
    powered,
    settings: sceneControls.map((id) => input(id).value),
  };
}
type HistoryEntry = {
  state: ReturnType<typeof editorState>;
  selection: string | null;
  multi?: string[];
};
const edits: HistoryEntry[] = [];
let cursor = -1;
function updateHistoryButtons() {
  el<HTMLButtonElement>('undo').disabled = cursor <= 0;
  el<HTMLButtonElement>('redo').disabled = cursor + 1 >= edits.length;
}
let draftId: string = crypto.randomUUID();
let navigation = 0;
let pendingDraft: Draft | undefined;
function autosave(state: DraftState) {
  const draft = { id: draftId, slug: routeSlug(), updated: Date.now(), state };
  pendingDraft = draft;
  if (history.state?.neonDraft !== draft.id) history.replaceState({ neonDraft: draft.id }, '');
  void saveDraft(draft)
    .then(() => {
      if (pendingDraft === draft) pendingDraft = undefined;
    })
    .catch(() => {
      if (draftId === draft.id)
        el('status').textContent = 'Local save failed. Export your project before closing.';
    });
}
// A reload can interrupt IndexedDB between the edit and its transaction commit.
// Keep that last edit with this navigation entry until the next page restores it.
window.addEventListener('pagehide', () => {
  if (pendingDraft && history.state?.neonDraft === pendingDraft.id) {
    history.replaceState({ neonDraft: pendingDraft.id, pendingDraft }, '');
  }
});
function recordEdit(persist = true) {
  const state = editorState();
  if (cursor >= 0 && JSON.stringify(state) === JSON.stringify(edits[cursor].state)) return;
  edits.splice(cursor + 1);
  edits.push({ state, selection: selected, multi: multiIds.size ? [...multiIds] : undefined });
  if (edits.length > 41) edits.shift();
  cursor = edits.length - 1;
  if (persist) autosave(state);
  updateHistoryButtons();
}
function stepHistory(direction: number) {
  const next = cursor + direction;
  if (next < 0 || next >= edits.length) return false;
  cursor = next;
  const { state, selection, multi } = edits[cursor];
  project = structuredClone(state.project);
  selected = selection;
  multiIds.clear();
  if (multi) {
    setMode('select');
    for (const id of multi) multiIds.add(id);
  }
  if (!shaping) selected = selectedGroupId();
  Object.assign(brush, state.brush);
  powered = state.powered;
  el('power').setAttribute('aria-pressed', String(powered));
  sceneControls.forEach((id, i) => (input(id).value = state.settings[i]));
  sync();
  rebuild();
  updateHistoryButtons();
  autosave(state);
  return true;
}
function dispose(g: THREE.Group) {
  for (const child of g.children.slice()) {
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
const selectionFrame = el('selection-frame');
const minimum = new THREE.Vector3(),
  maximum = new THREE.Vector3(),
  projected = new THREE.Vector3();
let hasFrame = false;
function refreshSelection() {
  hasFrame = false;
  if (group && mode === 'select' && (selected || multiIds.size)) {
    minimum.setScalar(Infinity);
    maximum.setScalar(-Infinity);
    for (const mesh of group.children) {
      if (
        !(mesh instanceof THREE.Mesh) ||
        (multiIds.size ? !multiIds.has(mesh.userData.id) : mesh.userData.id !== selected)
      )
        continue;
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
  const bar = el('object-bar');
  bar.style.left = clamp(right + 12, 10, el('viewport').clientWidth - bar.offsetWidth - 12) + 'px';
  bar.style.top = clamp(top, 12, el('viewport').clientHeight - 115) + 'px';
  Object.assign(selectionFrame.style, {
    left: left - 5 + 'px',
    top: top - 5 + 'px',
    width: right - left + 10 + 'px',
    height: bottom - top + 10 + 'px',
  });
}
function configureWallShadows() {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  key.castShadow = true;
  const size = matchMedia('(pointer: coarse)').matches ? 512 : 1024;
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
  glow.length = 0;
  spill.length = 0;
  levelsApplied = false;
  animate = animates(project) ? animator(project.tubes, project.animation) : null;
  const paths = project.tubes
    .filter((t) => t.points.length > 1)
    .flatMap(displayTubes)
    .map(tubePath);
  for (const { t, c: path, closed, segments } of paths) {
    // Set a common peak emission for SVG paints. The lower bound preserves
    // the darkness of near-black inks instead of amplifying them to full power.
    const ink = new THREE.Color(t.color);
    const svgGain = 0.6 / Math.max(0.35, ink.r, ink.g, ink.b);
    if (t.holes) {
      const vertices = (ring: Point[]) => ring.map(([x, y]) => new THREE.Vector2(x, y));
      const shape = new THREE.Shape(vertices(t.points));
      shape.holes = t.holes.map((hole) => new THREE.Path(vertices(hole)));
      const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: t.radius * 1.5,
        bevelEnabled: false,
      });
      const emission = powered ? t.emission * svgGain : 0;
      const face = new THREE.MeshStandardMaterial({
        color: ink.clone().multiplyScalar(1 / (1 + emission)),
        emissive: ink,
        emissiveIntensity: emission,
        roughness: 0.55,
      });
      const edge = face.clone();
      edge.emissiveIntensity *= 0.35;
      glow.push(
        { id: t.id, material: face, base: face.emissiveIntensity },
        { id: t.id, material: edge, base: edge.emissiveIntensity },
      );
      const mesh = new THREE.Mesh(geometry, [face, edge]);
      mesh.position.z = t.depth - t.radius;
      mesh.userData.id = selectionId(t);
      mesh.castShadow = true;
      group.add(mesh);
    } else {
      const lit = powered && t.emission > 0;
      // Emit from the visible surface. Refracting an inner mesh through a
      // screen-space buffer loses its radiance once the core spans a few pixels.
      const shell = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('white').lerp(ink, lit ? 0.78 : 0.16),
        emissive: ink,
        emissiveIntensity: lit ? t.emission * (t.svgStyle ? svgGain : 1.3) : 0,
        transmission: lit ? 0 : 0.95,
        thickness: t.radius * 0.65,
        ior: 1.46,
        roughness: 0.085,
        envMapIntensity: 1.25,
      });
      if (lit) {
        const chase = animate?.chase.get(t.id);
        const uniforms: ChaseUniforms | undefined = chase && {
          chaseOn: { value: 0 },
          chasePhase: { value: 0 },
          chaseBands: { value: chase.bands },
          chaseCycles: { value: chase.cycles },
          chaseDark: { value: chase.dark },
        };
        glow.push({ id: t.id, material: shell, base: shell.emissiveIntensity, chase: uniforms });
        shell.onBeforeCompile = (shader) => {
          // Gas looks brightest through the center of the round tube.
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
          totalEmissiveRadiance *= mix(0.30, 1.0, saturate(dot(normal,normalize(vViewPosition))));`,
          );
          if (!uniforms) return;
          // Chase: bands travel along the tube. Mirrors chaseLevel() in the sign package.
          Object.assign(shader.uniforms, uniforms);
          shader.vertexShader =
            'varying float vChaseU;\n' +
            shader.vertexShader.replace(
              '#include <uv_vertex>',
              '#include <uv_vertex>\nvChaseU = uv.x;',
            );
          shader.fragmentShader =
            'uniform float chaseOn, chasePhase, chaseBands, chaseCycles, chaseDark;\nvarying float vChaseU;\n' +
            shader.fragmentShader.replace(
              '#include <emissivemap_fragment>',
              `#include <emissivemap_fragment>
          float chaseWave = 0.5 + 0.5 * cos(6.28318530718 * (chaseBands * vChaseU - chaseCycles * chasePhase));
          totalEmissiveRadiance *= mix(1.0, chaseDark + (1.0 - chaseDark) * chaseWave * chaseWave * chaseWave, chaseOn);`,
            );
        };
        // Chasing shells compile their own program; the rest share one.
        if (uniforms) shell.customProgramCacheKey = () => 'neon-chase';
      }
      const mesh = new THREE.Mesh(
        new THREE.TubeGeometry(path, segments, t.radius, 24, closed),
        shell,
      );
      mesh.userData.id = selectionId(t);
      mesh.castShadow = true;
      group.add(mesh);
      if (!closed) {
        for (const u of [0, 1]) {
          const cap = new THREE.Mesh(new THREE.SphereGeometry(t.radius, 16, 10), shell);
          cap.position.copy(path.getPoint(u));
          cap.userData.id = selectionId(t);
          cap.castShadow = true;
          group.add(cap);
        }
      }
    }
    if (t.id !== drawingTubeId && project.wall !== 'floating' && project.showMounts !== false) {
      const back = -num('gap');
      for (const p of bracketPositions(path, closed)) {
        const length = p.z - back;
        if (length <= 0.02) continue;
        const stem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.012, 0.012, length, 10),
          new THREE.MeshStandardMaterial({ color: '#36323b', metalness: 0.65, roughness: 0.45 }),
        );
        stem.rotation.x = Math.PI / 2;
        stem.position.set(p.x, p.y, back + length / 2);
        stem.castShadow = true;
        const foot = new THREE.Mesh(
          new THREE.CylinderGeometry(0.027, 0.027, 0.015, 12),
          new THREE.MeshStandardMaterial({ color: '#55515a', metalness: 0.5, roughness: 0.55 }),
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
  if (powered && total > 0 && num('spill') > 0) {
    const budget = lightPool.length;
    for (let i = 0; i < budget; i++) {
      let d = ((i + 0.5) * total) / budget;
      for (const { t, c } of paths) {
        const len = c.getLength();
        if (d <= len) {
          const light = lightPool[i];
          light.color.set(t.color);
          light.intensity =
            ((t.emission * num('spill') * total) / budget) * 0.055 * (t.radius / 0.025);
          light.position.copy(c.getPointAt(Math.min(1, d / len)));
          spill.push({ id: t.id, light, base: light.intensity });
          break;
        }
        d -= len;
      }
    }
  }
  if (project.wall === 'plants' && !foliage) {
    foliage = plantFronds();
    wallMesh.add(foliage);
  }
  if (project.wall === 'billboard' && !billboardFrame) {
    billboardFrame = makeBillboardFrame();
    wallMesh.add(billboardFrame);
  }
  if (billboardFrame) billboardFrame.visible = project.wall === 'billboard';
  if (foliage) foliage.visible = project.wall === 'plants';
  wallMesh.visible = project.wall !== 'floating';
  renderer.shadowMap.needsUpdate = wallMesh.visible;
  wallMesh.position.z = -num('gap');
  if (project.wall !== 'floating') {
    const wall = wallMaterial(project.wall);
    if (wall.ready || !wallMesh.userData.surface) {
      wallMesh.material = wall.faces;
      wallMesh.userData.surface = project.wall;
    } else {
      // Keep the current finish until the new textures arrive instead of
      // flashing an untextured wall.
      const surface = project.wall;
      void wall.loaded.then(() => {
        if (project.wall === surface) rebuild();
      });
    }
    // White stone needs less additive spill to retain detail beside the tube.
    const spillGain = project.wall === 'marble' ? 0.14 : 1;
    wall.front.lightMapIntensity = powered ? num('spill') * spillGain : 0;
    wallLight.update(renderer, paths, num('gap'));
    renderer.shadowMap.needsUpdate = true;
  }
  bloom.strength = num('bloom');
  studio.intensity = num('room');
  key.intensity = num('room') * 2;
  fill.intensity = num('room');
  scene.environmentIntensity = num('room') * 0.85;
  renderer.toneMappingExposure = num('exposure');
  refreshSelection();
}
const wallLight = new WallLight();
function makeBillboardFrame() {
  const frame = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({
    color: 0x49535a,
    metalness: 0.62,
    roughness: 0.58,
  });
  function beam(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    angle = 0,
  ) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), steel);
    mesh.position.set(x, y, z);
    mesh.rotation.z = angle;
    frame.add(mesh);
  }
  for (const x of [-1.68, 1.68]) {
    beam(x, -1.65, -0.55, 0.18, 5.5, 0.18);
  }
  for (const y of [-2.72, -1.85, 1]) {
    beam(0, y, -0.68, 4.8, 0.08, 0.09);
  }
  for (let i = 0; i < 4; i++) {
    beam(
      (i - 1.5) * 1.16,
      -2.285,
      -0.68,
      0.055,
      1.45,
      0.06,
      (i % 2 ? 1 : -1) * Math.atan2(1.16, 0.87),
    );
  }
  return frame;
}
function makeWall(surface: WallFinish, loads: Promise<unknown>[]) {
  const loader = new THREE.TextureLoader();
  function map(kind: string) {
    let settle!: () => void;
    // A failed image still settles, so a missing map never holds the wall back.
    loads.push(new Promise<void>((done) => (settle = done)));
    const texture = loader.load(
      materialUrl(surface, kind),
      () => settle(),
      undefined,
      () => settle(),
    );
    texture.wrapS = texture.wrapT =
      surface === 'plants' ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping;
    if (surface === 'brick' || surface === 'concrete') texture.repeat.set(2.4, 1.6);
    texture.anisotropy = 4;
    if (kind === 'color') texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }
  const base = { map: map('color'), lightMap: wallLight.texture };
  switch (surface) {
    case 'marble':
      return new THREE.MeshPhysicalMaterial({
        ...base,
        color: 0xe2e0dd,
        roughness: 0.52,
        clearcoat: 0.1,
        clearcoatRoughness: 0.45,
      });
    case 'billboard':
      return new THREE.MeshStandardMaterial({ ...base, metalness: 0.28, roughness: 0.64 });
    case 'metal':
      return new THREE.MeshStandardMaterial({ ...base, metalness: 0.87, roughness: 0.43 });
    case 'glass':
      return new THREE.MeshPhysicalMaterial({
        ...base,
        roughness: 0.22,
        transmission: 0.28,
        thickness: 0.46,
        ior: 1.5,
        bumpMap: map('height'),
        bumpScale: 0.012,
      });
    case 'plants': {
      const leafRelief = map('height');
      return new THREE.MeshStandardMaterial({
        ...base,
        roughness: 0.76,
        displacementMap: leafRelief,
        displacementScale: 0.085,
        displacementBias: -0.025,
        bumpMap: leafRelief,
        bumpScale: 0.017,
      });
    }
    case 'mahogany':
      return new THREE.MeshPhysicalMaterial({
        ...base,
        roughness: 0.48,
        clearcoat: 0.28,
        clearcoatRoughness: 0.34,
      });
  }
  return new THREE.MeshStandardMaterial({
    ...base,
    normalMap: map('normal'),
    roughnessMap: map('roughness'),
    ...(surface === 'brick'
      ? {
          displacementMap: map('height'),
          displacementScale: 0.032,
          displacementBias: -0.018,
          aoMap: map('occlusion'),
          aoMapIntensity: 0.75,
        }
      : {}),
    normalScale: new THREE.Vector2(0.8, 0.8),
  });
}
type WallMaterial = ReturnType<typeof wallFaces> & { ready: boolean; loaded: Promise<void> };
const wallMaterials = new Map<WallFinish, WallMaterial>();
function wallMaterial(surface: WallFinish) {
  let material = wallMaterials.get(surface);
  if (!material) {
    const loads: Promise<unknown>[] = [];
    const faces = wallFaces(makeWall(surface, loads));
    const entry: WallMaterial = {
      ...faces,
      ready: false,
      loaded: Promise.all(loads).then(() => {
        entry.ready = true;
      }),
    };
    material = entry;
    wallMaterials.set(surface, material);
  }
  return material;
}
// At the standard front view, keep the original blur footprint. As the
// projected sign shrinks, shorten the sampling stride of every blur level.
function scaleHalo() {
  const height = renderer.domElement.height;
  const scale = (height / 1000) * (5.8 / cameraDistance());
  for (let i = 0; i < bloom.separableBlurMaterials.length; i++) {
    const target = bloom.renderTargetsHorizontal[i];
    bloom.separableBlurMaterials[i].uniforms.invSize.value.set(
      scale / target.width,
      scale / target.height,
    );
  }
}

const scenePanel = el('scene-menu');
const sceneToggle = el('scene-toggle');
function setSceneOpen(open: boolean, remember = true) {
  scenePanel.inert = !open;
  sceneToggle.setAttribute('aria-expanded', String(open));
  sceneToggle.title = open ? 'Close scene panel' : 'Open scene panel';
  sceneToggle.setAttribute('aria-label', sceneToggle.title);
  if (!remember) return;
  localStorage.setItem('neon-scene', open ? 'open' : 'closed');
  sceneToggle.focus();
}
sceneToggle.onclick = () => setSceneOpen(scenePanel.inert);
// The drawer starts open so the wall, lighting and layers are easy to find.
// Small screens start with it closed, since it would cover the sign.
const savedScene = localStorage.getItem('neon-scene');
setSceneOpen(savedScene ? savedScene === 'open' : !matchMedia('(max-width: 720px)').matches, false);

el('object-back').onclick = () => {
  sceneOverride = true;
  sync();
  el('scene-preset').querySelector<HTMLElement>('input:checked, input')?.focus();
};
el('object-settings').onclick = () => {
  sceneOverride = false;
  sync();
  if (scenePanel.inert) setSceneOpen(true, false);
};

// Layers are optional: everything they do also works by clicking the sign.
// The list stays closed until someone asks for it, then remembers the choice.
const layersPanel = el('layers-panel');
const layersToggle = el('layers-toggle');
function setLayersOpen(open: boolean, remember = true) {
  layersPanel.hidden = !open;
  layersToggle.setAttribute('aria-expanded', String(open));
  layersToggle.title = open ? 'Hide layers' : 'Show layers';
  if (remember) localStorage.setItem('neon-layers', open ? 'open' : 'closed');
}
layersToggle.onclick = () => setLayersOpen(layersToggle.getAttribute('aria-expanded') !== 'true');
el('layers-close').onclick = () => {
  setLayersOpen(false);
  layersToggle.focus();
};
setLayersOpen(localStorage.getItem('neon-layers') === 'open', false);

const metricsToggle = input('show-metrics');
const metrics = el('performance-metrics');
metricsToggle.checked = localStorage.getItem('neon-performance') === 'on';
metrics.hidden = !metricsToggle.checked;
let sampleStart: number | undefined;
let frameCount = 0;
metricsToggle.onchange = () => {
  metrics.hidden = !metricsToggle.checked;
  localStorage.setItem('neon-performance', metricsToggle.checked ? 'on' : 'off');
  sampleStart = undefined;
  metrics.textContent = '';
};
document.addEventListener('visibilitychange', () => {
  sampleStart = undefined;
});
function updateMetrics(time: number) {
  if (sampleStart === undefined) {
    sampleStart = time;
    frameCount = 0;
    return;
  }
  frameCount++;
  const elapsed = time - sampleStart;
  if (elapsed < 750) return;
  const frameMs = elapsed / frameCount;
  const { calls, triangles } = renderer.info.render;
  metrics.textContent =
    Math.round(1000 / frameMs) +
    ' FPS · ' +
    frameMs.toFixed(1) +
    ' ms · ' +
    calls +
    ' draw calls · ' +
    triangles.toLocaleString() +
    ' triangles';
  sampleStart = time;
  frameCount = 0;
}

function init() {
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#09090f');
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
  studio = new THREE.HemisphereLight('#cbd8ff', '#302030', 0.22);
  key = new THREE.DirectionalLight('#e5ecff', 0.44);
  key.position.set(-3, 4, 5);
  fill = new THREE.DirectionalLight('#d6c6ff', 0.22);
  fill.position.set(4, -1, 2);
  scene.add(studio, key, fill);
  const pmrem = new THREE.PMREMGenerator(renderer);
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
  group = new THREE.Group();
  lights = new THREE.Group();
  mounts = new THREE.Group();
  scene.add(group, lights, mounts);
  for (let i = 0; i < (matchMedia('(pointer: coarse)').matches ? 6 : 12); i++) {
    const light = new THREE.PointLight('#ffffff', 0, 2, 2);
    lightPool.push(light);
    lights.add(light);
  }
  wallMesh = new THREE.Mesh(wallGeometry(), wallMaterial('brick').faces);
  configureWallShadows();
  scene.add(wallMesh);
  el('render').append(renderer.domElement);
  composer = new EffectComposer(renderer);
  // Resolve subpixel tube coverage in HDR before the bloom threshold.
  composer.writeBuffer.samples = composer.readBuffer.samples = Math.min(
    4,
    renderer.capabilities.maxSamples,
  );
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.45, 0.5, 0.85); // Let a saturated channel contribute to bloom even when its luminance is low.
  // The soft knee avoids abrupt transitions as the brightness slider moves.
  bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader.replace(
    'luminance( texel.xyz )',
    'max(luminance(texel.rgb), 0.9 * max(texel.r, max(texel.g, texel.b)))',
  );
  bloom.materialHighPassFilter.uniforms.smoothWidth.value = 0.24;
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  observer = new ResizeObserver((entries) => {
    for (const entry of entries) {
      if (entry.target !== el('render')) continue;
      const b = entry.target.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      renderer.setSize(b.width, b.height);
      composer.setSize(b.width, b.height);
      scaleHalo();
      camera.aspect = b.width / b.height;
      viewShift = NaN;
      // Resizing clears the canvas after this frame was drawn. Draw again before
      // the browser paints so a resize never flashes an empty or stretched frame.
      renderFrame();
    }
    matchDraftFraming();
  });
  observer.observe(el('render'));
  observer.observe(el('viewport'));
  setupInlineText();
  controls.addEventListener('change', () => {
    scaleHalo();
    updateCompass();
    matchDraftFraming();
  });
  updateCompass();
  bindPointer();
  renderer.setAnimationLoop((time) => {
    if (el('editor').hidden) {
      sampleStart = undefined;
      return;
    }
    controls.update();
    // Count the whole displayed frame, including shadows and postprocessing.
    renderer.info.autoReset = Boolean(metrics.hidden);
    if (!metrics.hidden) renderer.info.reset();
    if (exporting) return;
    applyLevels(previewPlaying ? time / 1000 : null);
    renderFrame();
    if (!metrics.hidden) updateMetrics(time);
  });
}
// The canvas spans the whole editor. When the scene drawer narrows the
// viewport, shift the projection so the sign stays centered in what is visible.
let viewShift = 0;
function fitViewToStage() {
  const canvas = renderer.domElement;
  const width = canvas.clientWidth,
    height = canvas.clientHeight;
  const shift = shaping || !width ? 0 : Math.max(0, (width - el('viewport').clientWidth) / 2);
  if (shift === viewShift) return;
  viewShift = shift;
  if (shift) camera.setViewOffset(width, height, shift, 0, width, height);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
function renderFrame() {
  fitViewToStage();
  positionSelection();
  inlineText?.frame(camera);
  composer.render();
}
// Dim tubes, their spill and the wall light for the animation at `time`
// seconds, or restore full power with null. Cheap enough to run every frame.
function applyLevels(time: number | null) {
  const levels = animate && powered && time !== null ? animate.levels(time) : null;
  if (!levels && !levelsApplied) return;
  const phase = levels ? animate!.phase(time!) : 0;
  for (const g of glow) {
    if (g.chase) {
      // The shader draws the bands, so the tube keeps its full emission.
      g.chase.chaseOn.value = levels ? 1 : 0;
      g.chase.chasePhase.value = phase;
      g.material.emissiveIntensity = g.base;
    } else g.material.emissiveIntensity = g.base * (levels?.get(g.id) ?? 1);
  }
  for (const s of spill) s.light.intensity = s.base * (levels?.get(s.id) ?? 1);
  if (wallMesh.visible) wallLight.setLevels(renderer, levels);
  levelsApplied = !!levels;
}
function sync() {
  if (shaping) draft.render();
  syncAnimationControls();
  el('multi-bar').hidden = mode !== 'select' || multiIds.size < 2;
  el('multi-count').textContent = multiIds.size + ' selected';
  el<HTMLButtonElement>('make-group').disabled = multiIds.size < 2;
  const many = multiIds.size > 1;
  el('object-bar').hidden = !many && !selected && mode !== 'draw';
  // The side panel follows the selection: scene settings with nothing picked,
  // the object's settings otherwise. "Scene" in that pane switches back until
  // the selection changes.
  const paneKey = [mode, selected ?? '', ...multiIds].join('|');
  if (paneKey !== lastPaneKey) sceneOverride = false;
  lastPaneKey = paneKey;
  const showObject = !el('object-bar').hidden && !sceneOverride;
  el('object-menu').hidden = !showObject;
  el('scene-pane').hidden = showObject;
  if (showObject !== objectPaneShown) el('scene-menu').scrollTop = 0;
  objectPaneShown = showObject;
  el('ungroup').hidden = many || !current()?.groups?.length;
  if (shaping || (!selected && !many)) {
    el('object-bar').style.left = '';
    el('object-bar').style.top = '';
  }
  refreshSelection();
  input('show-mounts').checked = project.showMounts !== false;
  input('show-mounts').disabled = project.wall === 'floating';
  el('title-text').textContent = project.name;
  const t = current();
  const members = selectedTubes();
  const v = t || (many ? members[0] : undefined) || brush;
  el('smoothing-label').hidden =
    many || !!t?.groups?.length || (!!t && t.smoothing === undefined && t.name !== 'Freehand tube');
  const svgFace = selectedTubes().find((member) => member.holes);
  el('svg-style-row').hidden = many || !svgFace || !!t?.groups?.length;
  el<HTMLSelectElement>('svg-style').value = svgFace?.svgStyle ?? 'solid';
  el<HTMLSelectElement>('object-effect').value = many
    ? members.every((m) => m.effect === members[0].effect)
      ? (members[0].effect ?? '')
      : ''
    : (t?.effect ?? '');
  el('object-title').textContent = many
    ? multiIds.size + ' objects'
    : t?.groups?.length
      ? 'Group'
      : svgFace || t?.svgStyle
        ? 'SVG'
        : 'Tube';
  const smoothing = el<HTMLSelectElement>('smoothing');
  smoothing.selectedIndex = (v.smoothing ?? 0) === 0 ? 0 : v.smoothing === 0.1 ? 1 : 2;
  syncTubeStyle(selected || many ? members : [brush]);
  syncScenePreset();
  input('color').value = v.color;
  input('diam').value = String(v.radius);
  input('emit').value = String(v.emission);
  input('depth').value = String(v.depth);
  input('wall-' + project.wall).checked = true;
  const groupId = selectedGroupId();
  el('delete-label').textContent = many
    ? 'Delete ' + multiIds.size
    : t?.groups?.length
      ? 'Delete group'
      : selected !== groupId
        ? 'Delete part'
        : svgFace || t?.svgStyle
          ? 'Delete logo'
          : 'Delete';
  renderLayers(
    el('layers'),
    project.tubes,
    selectionKeys(),
    (id, shift) => {
      setMode('select');
      const ids = shift ? selectionKeys() : new Set<string>();
      if (!ids.delete(id)) ids.add(id);
      selectObjects(ids);
    },
    ungroupLayer,
  );
  el('layers-empty').hidden = project.tubes.length > 0;
  el<HTMLButtonElement>('delete').disabled = !t && !many;
  el<HTMLButtonElement>('duplicate').disabled = !t && !many;
  values();
}
function selectionKeys() {
  const id = selectedGroupId();
  return new Set(multiIds.size ? multiIds : id ? [id] : []);
}
function rememberSingle(id: string | null) {
  multiIds.clear();
  edits[cursor].selection = id;
  edits[cursor].multi = undefined;
}
function selectObjects(ids: Set<string>) {
  selected = ids.size === 1 ? [...ids][0] : null;
  rememberSingle(selected);
  if (ids.size > 1) {
    for (const id of ids) multiIds.add(id);
    edits[cursor].multi = [...ids];
  }
  sync();
}
function setMode(m: string) {
  if (m !== mode) inlineText?.close(true);
  if (m !== 'select') multiIds.clear();
  mode = m;
  el('viewport').dataset.mode = m;
  if (renderer) renderer.domElement.style.cursor = '';
  refreshSelection();
  if (controls) controls.enabled = m === 'orbit';
  el('text-tool').setAttribute('aria-pressed', String(m === 'text'));
  el('status').textContent = m === 'text' ? 'Click to place text' : '';
  for (const k of ['select', 'draw', 'orbit']) el(k).setAttribute('aria-pressed', String(k === m));
  if (m === 'draw') {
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
  const stage = el('viewport');
  const aspect = stage.clientWidth / Math.max(1, stage.clientHeight);
  controls.target.set(0, 0, 0);
  camera.position.set(0, 0, Math.max(5.8, 5.2 / Math.max(0.4, aspect)));
  controls.update();
  matchDraftFraming();
}
function open(p: Project, draft?: Draft) {
  navigation++;
  previewAbort?.abort();
  draftId = draft?.id ?? crypto.randomUUID();
  if (draft) {
    Object.assign(brush, draft.state.brush);
    sceneControls.forEach((id, i) => (input(id).value = draft.state.settings[i]));
    history.replaceState({ neonDraft: draft.id }, '', routeUrl(draft.slug));
  }
  inlineText?.close(false);
  multiIds.clear();
  project = p;
  lastScene = undefined;
  selected = null;
  edits.length = 0;
  cursor = -1;
  powered = draft?.state.powered ?? true;
  el('power').setAttribute('aria-pressed', String(powered));
  el('home').hidden = true;
  el('editor').hidden = false;
  recordEdit(false);
  el('back').hidden = false;
  titleButton.disabled = false;
  document.body.classList.add('editing');
  setView(shaping);
  try {
    if (!renderer) init();
    resetView();
    setMode(shaping ? 'select' : 'orbit');
    sync();
    rebuild();
    revealWhenReady();
  } catch (e) {
    el('status').textContent = '3D renderer unavailable: ' + String(e);
  }
}
// Hold the canvas back until the wall's textures arrive, then fade it in,
// so a sign never appears on a blank wall that pops in a moment later.
let revealTicket = 0;
function revealWhenReady() {
  const ticket = ++revealTicket;
  const stage = el('render');
  const wall = project.wall === 'floating' ? undefined : wallMaterial(project.wall);
  if (!wall || wall.ready) {
    stage.classList.remove('loading');
    return;
  }
  stage.classList.add('loading');
  const timeout = new Promise((done) => setTimeout(done, 2500));
  void Promise.race([wall.loaded, timeout]).then(() => {
    if (ticket === revealTicket) stage.classList.remove('loading');
  });
}
// Rename the open sign in place from the header.
const titleButton = el<HTMLButtonElement>('title'),
  titleInput = input('title-input');
titleButton.onclick = () => {
  titleInput.value = project.name;
  titleButton.hidden = true;
  titleInput.hidden = false;
  titleInput.focus();
  titleInput.select();
};
function finishRename(save: boolean, refocus = false) {
  if (titleInput.hidden) return;
  const name = titleInput.value.trim().slice(0, 60);
  titleInput.hidden = true;
  titleButton.hidden = false;
  if (save && name && name !== project.name) {
    project.name = name;
    sync();
    recordEdit();
  }
  if (refocus) titleButton.focus();
}
titleInput.onkeydown = (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    finishRename(true, true);
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    finishRename(false, true);
  }
};
titleInput.onblur = () => finishRename(true);
const newDialog = el<HTMLDialogElement>('new-dialog');
function startFresh() {
  Object.assign(brush, defaultBrush);
  for (const id of sceneControls) input(id).value = input(id).defaultValue;
  el('status').textContent = '';
  history.replaceState(null, '', routeUrl('blank'));
  open(blankProject());
  autosave(edits[cursor].state);
}
el('new-sign').onclick = () => {
  const blank = blankProject();
  const hasWork =
    project.tubes.length > 0 ||
    project.wall !== blank.wall ||
    project.showMounts === false ||
    project.name !== blank.name ||
    !powered ||
    edits.length > 1 ||
    JSON.stringify(brush) !== JSON.stringify(defaultBrush) ||
    sceneControls.some((id) => input(id).value !== input(id).defaultValue);
  if (hasWork) {
    newDialog.returnValue = '';
    newDialog.showModal();
  } else startFresh();
};
newDialog.onclose = () => {
  if (newDialog.returnValue === 'clear') startFresh();
};

function showGallery() {
  inlineText?.close(true);
  if (!el('editor').hidden) capturePreview();
  history.replaceState({ neonGallery: true }, '', routeUrl());
  const ticket = ++navigation;
  const home = el('home');
  el('gallery-status').replaceChildren();
  // The hero and saved signs sit above the starters. Wait briefly for local
  // storage so the starters don't jump down once it answers.
  home.setAttribute('aria-busy', 'true');
  const settle = () => {
    if (ticket === navigation) home.removeAttribute('aria-busy');
  };
  setTimeout(settle, 400);
  void renderSaved(ticket).finally(settle);

  document.body.classList.remove('editing');
  el('title-text').textContent = 'Gallery';
  finishRename(false);
  titleButton.disabled = true;
  el('home').hidden = false;
  el('editor').hidden = true;
  el('back').hidden = true;
}

async function renderSaved(ticket = navigation) {
  const drafts = await listDrafts().catch(() => {
    if (ticket === navigation)
      el('gallery-status').textContent = 'Locally saved signs could not be loaded.';
    return [];
  });
  const previews = await readPreviews(drafts.map((draft) => draft.id)).catch(
    () => new Map<string, Preview>(),
  );
  if (ticket !== navigation) return;
  for (const url of previewUrls.splice(0)) URL.revokeObjectURL(url);
  // A preview counts only if it was rendered after the draft's last edit.
  const clips = new Map<string, Clip>();
  for (const draft of drafts) {
    const preview = previews.get(draft.id);
    if (!preview || preview.rendered < draft.updated) continue;
    const url = (blob: Blob) => {
      const href = URL.createObjectURL(blob);
      previewUrls.push(href);
      return href;
    };
    clips.set(draft.id, {
      poster: url(preview.poster),
      video: preview.video && url(preview.video),
    });
  }
  const [latest, ...rest] = drafts;
  if (latest)
    renderResume(
      latest.state.project,
      edited(latest.updated),
      'Keep editing',
      () => openDraft(latest.id, ticket),
      clips.get(latest.id),
    );
  else {
    const featured = presets.find((item) => item.slug === 'cosmic-diner')!;
    renderResume(
      featured.create(),
      featured.description,
      'Start from this sign',
      () => openPreset(featured.slug),
      starterClip(featured.slug),
    );
  }
  const saved = el('saved-gallery');
  saved.replaceChildren(...rest.map((draft) => savedCard(draft, ticket, clips.get(draft.id))));
  el('saved-section').hidden = !rest.length;
}

async function openDraft(id: string, ticket: number) {
  const draft = await readDraft(id).catch(() => undefined);
  if (ticket !== navigation) return;
  if (!draft) {
    el('gallery-status').textContent = 'This saved sign could not be opened.';
    return;
  }
  history.pushState({ neonDraft: draft.id }, '', routeUrl(draft.slug));
  open(draft.state.project, draft);
}
function openPreset(slug: string) {
  const preset = presets.find((item) => item.slug === slug)!;
  history.pushState(null, '', routeUrl(slug));
  openStarter(preset);
}

const surfaceName = (project: Project) => surfaces[project.wall];
// A sign that's steady overall but has moving parts is named for the first part's effect.
const motionName = (project: Project) => {
  if (!animates(project)) return undefined;
  const sign = project.animation?.preset ?? 'flicker';
  const id =
    sign !== 'steady' ? sign : project.tubes.find((t) => t.effect && t.effect !== 'steady')?.effect;
  return animationPresets.find((item) => item.id === id)?.name ?? 'Animated';
};

type Clip = { poster: string; video?: string };
const previewUrls: string[] = [];
/** The rendered clip when there is one, or the drawn approximation when there isn't or it fails to load. */
function artFor(
  project: Project,
  clip: Clip | undefined,
  options: Parameters<typeof signArt>[1],
): SignArt {
  if (!clip) return signArt(project, options);
  let current = clipArt({
    ...clip,
    fallback: () => {
      const drawn = signArt(project, options);
      current.element.replaceWith(drawn.element);
      current = drawn;
    },
  });
  return {
    get element() {
      return current.element;
    },
    animated: current.animated || animates(project),
    play: () => current.play(),
    pause: () => current.pause(),
  };
}

/** The most recent sign, large and running on its own wall, with a way back in. */
function renderResume(
  project: Project,
  detail: string,
  action: string,
  onOpen: () => void,
  clip?: Clip,
) {
  const art = artFor(project, clip, { pad: 0.08, glow: 1.3 });
  const heading = document.createElement('h2');
  heading.textContent = project.name;
  heading.id = 'resume-name';
  const meta = document.createElement('p');
  meta.textContent = [surfaceName(project), motionName(project), detail]
    .filter(Boolean)
    .join(' · ');
  const button = document.createElement('button');
  button.className = 'solid';
  button.textContent = action;
  button.onclick = onOpen;
  const artBox = document.createElement('div');
  artBox.className = 'resume-art';
  artBox.append(art.element);
  const copy = document.createElement('div');
  copy.className = 'resume-copy';
  copy.append(heading, meta, button);
  const resume = el('resume');
  resume.style.background = clip ? '' : wallBackground(project.wall, 0.35);
  resume.classList.toggle('has-clip', !!clip);
  resume.style.setProperty('--poster', clip ? `url("${clip.poster}")` : 'none');
  resume.setAttribute('aria-labelledby', 'resume-name');
  resume.replaceChildren(artBox, copy);
  resume.hidden = false;
  playWhenVisible(resume, art);
}

/** A sign card: lit on its own wall, playing its loop when you hover or focus it. */
function galleryCard(
  project: Project,
  name: string,
  detail: string,
  link: HTMLAnchorElement | HTMLButtonElement,
  clip?: Clip,
) {
  const art = artFor(project, clip, { minAspect: 1.3 });
  const stage = document.createElement('div');
  stage.className = 'card-stage';
  stage.style.background = wallBackground(project.wall);
  stage.append(art.element);
  const motion = motionName(project);
  if (motion) {
    const badge = document.createElement('span');
    badge.className = 'card-badge';
    badge.textContent = motion;
    stage.append(badge);
  }
  const title = document.createElement('strong');
  title.textContent = name;
  link.classList.add('card-link');
  link.append(title);
  const meta = document.createElement('small');
  meta.textContent = detail;
  const text = document.createElement('div');
  text.className = 'card-text';
  const label = document.createElement('div');
  label.append(link, meta);
  text.append(label);
  const card = document.createElement('article');
  card.className = 'card';
  card.append(stage, text);
  playOnAttention(card, art);
  return card;
}

function savedCard(draft: Draft, ticket: number, clip?: Clip) {
  const project = draft.state.project;
  const link = document.createElement('button');
  link.type = 'button';
  link.onclick = () => void openDraft(draft.id, ticket);
  const card = galleryCard(
    project,
    project.name,
    `${surfaceName(project)} · ${edited(draft.updated)}`,
    link,
    clip,
  );
  const more = document.createElement('button');
  more.className = 'card-more';
  more.innerHTML =
    '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="3.5" cy="8" r="1.3"/><circle cx="8" cy="8" r="1.3"/><circle cx="12.5" cy="8" r="1.3"/></svg>';
  more.setAttribute('aria-label', 'More for ' + project.name);
  more.setAttribute('aria-haspopup', 'menu');
  more.setAttribute('aria-expanded', 'false');
  const menu = document.createElement('div');
  menu.className = 'card-menu';
  menu.setAttribute('role', 'menu');
  menu.hidden = true;
  const item = (label: string, run: () => void, danger = false) => {
    const button = document.createElement('button');
    button.setAttribute('role', 'menuitem');
    button.textContent = label;
    if (danger) button.className = 'danger';
    button.onclick = () => {
      closeCardMenu();
      run();
    };
    return button;
  };
  menu.append(
    item('Rename', () => renameCard(card, draft)),
    item('Duplicate', () => void duplicateDraft(draft)),
    item('Delete', () => void removeDraft(draft), true),
  );
  more.onclick = (event) => {
    event.stopPropagation();
    const opening = menu.hidden;
    closeCardMenu();
    if (!opening) return;
    menu.hidden = false;
    more.setAttribute('aria-expanded', 'true');
    openCardMenu = () => {
      menu.hidden = true;
      more.setAttribute('aria-expanded', 'false');
    };
    menu.querySelector('button')!.focus();
  };
  card.querySelector('.card-text')!.append(more, menu);
  return card;
}
let openCardMenu: (() => void) | undefined;
function closeCardMenu() {
  openCardMenu?.();
  openCardMenu = undefined;
}
document.addEventListener('click', (event) => {
  if (!(event.target as Element).closest?.('.card-menu')) closeCardMenu();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && openCardMenu) {
    closeCardMenu();
    event.preventDefault();
  }
});

async function duplicateDraft(draft: Draft) {
  const id = crypto.randomUUID();
  const copy: Draft = { ...structuredClone(draft), id, updated: Date.now() };
  copy.state.project.name = draft.state.project.name + ' copy';
  const preview = (await readPreviews([draft.id]).catch(() => undefined))?.get(draft.id);
  await saveDraft(copy);
  // The copy looks the same, so it can share the original's clip.
  if (preview && preview.rendered >= draft.updated)
    await savePreview({ ...preview, id, rendered: copy.updated }).catch(() => {});
  await renderSaved();
}

function renameCard(card: HTMLElement, draft: Draft) {
  const field = document.createElement('input');
  field.className = 'card-rename';
  field.value = draft.state.project.name;
  field.setAttribute('aria-label', 'Sign name');
  card.querySelector('.card-link')!.replaceWith(field);
  field.select();
  let done = false;
  const finish = (save: boolean) => {
    if (done) return;
    done = true;
    const name = field.value.trim();
    if (!save || !name || name === draft.state.project.name) {
      void renderSaved();
      return;
    }
    draft.state.project.name = name;
    void saveDraft(draft).then(() => renderSaved());
  };
  field.onkeydown = (event) => {
    if (event.key === 'Enter') finish(true);
    if (event.key === 'Escape') {
      event.stopPropagation();
      finish(false);
    }
  };
  field.onblur = () => finish(true);
}

async function removeDraft(draft: Draft) {
  await deleteDraft(draft.id);
  await renderSaved();
  const status = el('gallery-status');
  const undo = document.createElement('button');
  undo.textContent = 'Undo';
  undo.onclick = () => {
    status.replaceChildren();
    void saveDraft(draft).then(() => renderSaved());
  };
  status.replaceChildren(`Deleted “${draft.state.project.name}”. `, undo);
}

async function openFromUrl() {
  upgradeHashRoute();
  const slug = routeSlug();
  const ticket = ++navigation;
  const id = history.state?.neonDraft;
  if (id || (!slug && !history.state?.neonGallery)) {
    const pending: Draft | undefined = history.state?.pendingDraft;
    const draft = pending ?? (await readDraft(id).catch(() => undefined));
    if (ticket !== navigation) return;
    if (draft && (!slug || slug === draft.slug)) {
      open(draft.state.project, draft);
      if (pending) autosave(draft.state);
      return;
    }
  }
  const preset = presets.find((item) => item.slug === slug);
  if (preset) openStarter(preset);
  else showGallery();
}

for (const preset of presets) {
  if (preset.slug === 'blank') continue; // New sign in the header starts a blank one.
  const link = document.createElement('a');
  link.href = routeUrl(preset.slug).href;
  link.onclick = (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openPreset(preset.slug);
  };
  el('gallery').append(
    galleryCard(preset.create(), preset.name, preset.description, link, starterClip(preset.slug)),
  );
}
el('gallery-new').onclick = startFresh;
function goHome() {
  if (el('editor').hidden && !el('home').hidden) {
    scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  history.pushState({ neonGallery: true }, '', routeUrl());
  showGallery();
  scrollTo({ top: 0 });
}
el('back').onclick = goHome;
const homeLink = el<HTMLAnchorElement>('home-link');
homeLink.href = routeUrl().href;
homeLink.onclick = (event) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
    return;
  event.preventDefault();
  goHome();
};
window.addEventListener('popstate', openFromUrl);
function activateOrbit() {
  if (shaping) setView(false);
  setMode('orbit');
}
el('orbit').onclick = activateOrbit;
for (const k of ['select', 'draw']) el(k).onclick = () => setMode(k);
el('reset-view').onclick = resetView;
el('power').onclick = () => {
  powered = !powered;
  el('power').setAttribute('aria-pressed', String(powered));
  rebuild();
  recordEdit();
};

function syncAnimationControls() {
  const a = project.animation ?? defaultAnimation('steady');
  const on = animates(project);
  setChoice('anim-preset', a.preset);
  input('anim-period').value = String(a.period);
  input('anim-amount').value = String(a.amount);
  values();
  const about = animationPresets.find((p) => p.id === a.preset)!.about;
  el('anim-about').textContent = about[0].toUpperCase() + about.slice(1) + '.';
  for (const id of ['anim-period', 'anim-amount', 'anim-shuffle', 'anim-play'])
    el<HTMLInputElement>(id).disabled = !on;
  el('animate').dataset.animated = String(on);
  el('animate-label').textContent = !on
    ? 'Animate'
    : a.preset === 'steady'
      ? 'Mixed'
      : animationPresets.find((p) => p.id === a.preset)!.name;
  const mixed = project.tubes.some((t) => t.effect);
  el('anim-mixed').hidden = !mixed;
  el('anim-play').textContent = previewPlaying ? 'Pause' : 'Play';
  el('anim-play').setAttribute('aria-pressed', String(previewPlaying));
}
function setAnimation(change: Partial<Animation>) {
  const next = { ...(project.animation ?? defaultAnimation(change.preset)), ...change };
  // Keep loop settings while any object still runs its own effect.
  if (next.preset === 'steady' && !project.tubes.some((t) => t.effect && t.effect !== 'steady'))
    delete project.animation;
  else project.animation = next;
  rebuild();
  syncAnimationControls();
}
function setObjectEffect(effect: AnimationPreset | '') {
  for (const t of selectedTubes()) {
    if (effect) t.effect = effect;
    else delete t.effect;
  }
  if (effect && effect !== 'steady') {
    previewPlaying = true;
    project.animation ??= defaultAnimation('steady');
  }
  setAnimation({});
}
/** Check the style tile that matches the selection's look, or none. */
function syncTubeStyle(targets: Pick<Tube, 'color' | 'radius' | 'emission' | 'effect'>[]) {
  const match = matchingTubeStyle(targets);
  for (const option of document.querySelectorAll<HTMLInputElement>('input[name="tube-style"]'))
    option.checked = option.value === match?.id;
}
el('tube-style').onchange = () => {
  const style = tubeStyles.find((s) => s.id === choice('tube-style'));
  if (!style) return;
  if (selected || multiIds.size) {
    // A style sets the whole look, including the object's own effect.
    if (applyTubeStyle(selectedTubes(), style)) {
      previewPlaying = true;
      project.animation ??= defaultAnimation('steady');
    }
    setAnimation({});
  } else {
    // The drawing brush takes the glass; effects belong to objects.
    Object.assign(brush, { color: style.color, radius: style.radius, emission: style.emission });
  }
  sync();
  recordEdit();
};
el<HTMLSelectElement>('object-effect').onchange = () => {
  setObjectEffect(el<HTMLSelectElement>('object-effect').value as AnimationPreset | '');
  recordEdit();
};
el('anim-preset').onchange = () => {
  const preset = choice('anim-preset') as Animation['preset'];
  if (preset !== 'steady') previewPlaying = true;
  setAnimation({ preset });
  recordEdit();
};
input('anim-period').oninput = () => setAnimation({ period: num('anim-period') });
input('anim-amount').oninput = () => setAnimation({ amount: num('anim-amount') });
for (const id of ['anim-period', 'anim-amount']) input(id).onchange = () => recordEdit();
el('anim-shuffle').onclick = () => {
  const { seed } = project.animation ?? defaultAnimation();
  setAnimation({ seed: (seed % animationLimits.seed.max) + 1 });
  recordEdit();
};
el('anim-play').onclick = () => {
  previewPlaying = !previewPlaying;
  syncAnimationControls();
};
for (const [id, key] of [
  ['color', 'color'],
  ['diam', 'radius'],
  ['emit', 'emission'],
  ['depth', 'depth'],
] as const) {
  input(id).oninput = () => {
    for (const target of selected || multiIds.size ? selectedTubes() : [brush]) {
      if (key === 'color') target.color = input(id).value;
      else target[key] = num(id);
    }
    rebuild();
  };
  input(id).onchange = () => {
    sync();
    recordEdit();
  };
}
el<HTMLSelectElement>('smoothing').onchange = () => {
  const width = num('smoothing');
  const t = current();
  if (t) t.smoothing = width;
  if (!t || mode === 'draw') brush.smoothing = width;
  rebuild();
  recordEdit();
};
function lighting() {
  return Object.fromEntries(sceneControls.map((id) => [id, num(id)])) as Lighting;
}
function setLighting(next: Lighting) {
  for (const id of sceneControls) input(id).value = String(next[id]);
}
/** Check the scene preset tile that matches the wall and lighting, or none. */
function syncScenePreset() {
  const match = matchingScene(project.wall, lighting());
  for (const option of document.querySelectorAll<HTMLInputElement>('input[name="scene-preset"]'))
    option.checked = option.value === match?.id;
  if (match) lastScene = match;
  el('wall-name').textContent = surfaces[project.wall];
  el('custom-summary').textContent = match ? '' : lastScene ? 'Edited' : 'Custom';
  const reset = el('scene-reset');
  reset.hidden = !!match || !lastScene;
  reset.textContent = lastScene ? 'Reset to ' + lastScene.name : '';
}
el('scene-reset').onclick = () => {
  if (!lastScene) return;
  project.wall = lastScene.wall;
  setLighting(lastScene.lighting);
  sync();
  rebuild();
  revealWhenReady();
  recordEdit();
};
el('scene-preset').onchange = () => {
  const preset = scenePresets.find((s) => s.id === choice('scene-preset'));
  if (!preset) return;
  project.wall = preset.wall;
  setLighting(preset.lighting);
  sync();
  rebuild();
  revealWhenReady();
  recordEdit();
};
/** Open a starter in its own scene, or under default lighting. */
function openStarter(preset: Starter) {
  setLighting(scenePresets.find((s) => s.id === preset.scene)?.lighting ?? defaultLighting);
  open(preset.create());
}
el('wall').onchange = (event) => {
  const choice = event.target;
  if (!(choice instanceof HTMLInputElement)) return;
  project.wall = choice.value as Project['wall'];
  sync();
  rebuild();
  recordEdit();
};
for (const id of sceneControls) {
  input(id).oninput = () => {
    rebuild();
    syncScenePreset();
  };
  input(id).onchange = () => recordEdit();
}
input('show-mounts').onchange = () => {
  project.showMounts = input('show-mounts').checked;
  rebuild();
  recordEdit();
};
const textDialog = el<HTMLDialogElement>('text-dialog');
const svgFile = input('svg-file');
const pickSvg = () => svgFile.click();
el('import-svg').onclick = pickSvg;
el('gallery-svg').onclick = pickSvg;
const looksLikeSvg = (text: string) =>
  /^\s*(?:<\?xml\b|<!DOCTYPE\s+svg\b|<!--|<svg[\s>])/i.test(text);
const svgFileType = (file: File) => file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);

async function importSvg(source: File | string, anchor: Point = [0, 0]) {
  const gallery = el('editor').hidden;
  const original = project;
  const status = el(gallery ? 'gallery-status' : 'status');
  try {
    if (source instanceof File && !svgFileType(source))
      throw new Error('Choose an SVG file with vector outlines.');
    if (source instanceof File && source.size > 256_000)
      throw new Error('This SVG is too detailed. Try a simpler outline.');
    const name =
      source instanceof File ? source.name.replace(/\.svg$/i, '') || 'SVG outline' : 'SVG outline';
    const text = typeof source === 'string' ? source : await source.text();
    if (original !== project || el('editor').hidden !== gallery) return;
    const tubes = svgTubes(text, name, anchor, brush);
    const firstSign = gallery || !project.tubes.length;
    if (gallery) open({ ...blankProject(), name });
    project.tubes.push(...tubes);
    const orbit = firstSign && !shaping;
    multiIds.clear();
    selected = orbit ? null : selectionId(tubes[0]);
    setMode(orbit ? 'orbit' : 'select');
    rebuild();
    recordEdit();
    status.textContent = '';
  } catch (error) {
    if (original === project && el('editor').hidden === gallery)
      status.textContent = error instanceof Error ? error.message : 'Could not read this SVG.';
  }
}
svgFile.onchange = () => {
  if (svgFile.files?.[0]) void importSvg(svgFile.files[0]);
  svgFile.value = '';
};
function svgSource(data: DataTransfer) {
  const file = Array.from(data.files).find(svgFileType);
  if (file) return file;
  const text = data.getData('image/svg+xml') || data.getData('text/plain');
  return looksLikeSvg(text) ? text : null;
}
document.addEventListener('paste', (event) => {
  if (
    !event.clipboardData ||
    textDialog.open ||
    (event.target instanceof HTMLElement &&
      (event.target.isContentEditable ||
        event.target.closest('textarea,input:not([type=range]):not([type=color])')))
  )
    return;
  const source = svgSource(event.clipboardData);
  if (source) {
    event.preventDefault();
    void importSvg(source);
  }
});
app.addEventListener('dragover', (event) => {
  if (
    !textDialog.open &&
    event.dataTransfer?.types.some((type) =>
      ['Files', 'image/svg+xml', 'text/plain'].includes(type),
    )
  )
    event.preventDefault();
});
app.addEventListener('drop', (event) => {
  if (!event.dataTransfer || textDialog.open) return;
  const source = svgSource(event.dataTransfer) ?? event.dataTransfer.files[0];
  if (!source) return;
  event.preventDefault();
  let anchor: Point = [0, 0];
  const stage = el('viewport');
  if (!el('editor').hidden && stage.contains(event.target as Node)) {
    if (shaping) {
      const svg = document.querySelector<SVGSVGElement>('#draft')!;
      const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(
        svg.getScreenCTM()!.inverse(),
      );
      anchor = [p.x, -p.y];
    } else if (camera) {
      const b = renderer.domElement.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(
        new THREE.Vector2(
          ((event.clientX - b.left) / b.width) * 2 - 1,
          1 - ((event.clientY - b.top) / b.height) * 2,
        ),
        camera,
      );
      const point = ray.ray.intersectPlane(
        new THREE.Plane(new THREE.Vector3(0, 0, 1), -brush.depth),
        new THREE.Vector3(),
      );
      if (point && Math.abs(point.x) < 3 && Math.abs(point.y) < 2) anchor = [point.x, point.y];
    }
  }
  void importSvg(source, anchor);
});
el('text-tool').onclick = () => setMode('text');
el('cancel-text').onclick = () => textDialog.close();
const styleInputs = Array.from(
  document.querySelectorAll<HTMLInputElement>('input[name="letter-style"]'),
);
const chosenStyle = () => styleInputs.find((option) => option.checked)!.value as LetterStyle;

function previewLettering() {
  if (!textDialog.open) return;
  const value = input('sign-text').value.trim();
  let error = '';
  for (const option of styleInputs) {
    const style = option.value as LetterStyle;
    const svg = document.querySelector<SVGSVGElement>('#preview-' + style)!;
    svg.replaceChildren();
    try {
      const tubes = lettering(value || 'After Hours', brush, style);
      if (!tubes.length) throw new Error('Enter visible characters.');
      let w = 0,
        h = 0;
      for (const t of tubes) {
        const path = document.createElementNS(svg.namespaceURI, 'path');
        const samples = tubePath(t).c.getPoints(Math.max(8, t.points.length * 2));
        path.setAttribute(
          'd',
          samples
            .map(({ x, y }, i) => {
              w = Math.max(w, Math.abs(x));
              h = Math.max(h, Math.abs(y));
              return (i ? 'L' : 'M') + x.toFixed(4) + ' ' + (-y).toFixed(4);
            })
            .join(' '),
        );
        path.setAttribute('stroke-width', String(2 * t.radius));
        svg.append(path);
      }
      w = Math.max(w + 0.06, 0.7);
      h = Math.max(h + 0.06, 0.28);
      svg.setAttribute('viewBox', [-w, -h, 2 * w, 2 * h].join(' '));
      svg.style.color = brush.color;
    } catch (e) {
      if (option.checked) error = e instanceof Error ? e.message : 'Unable to preview lettering.';
      const note = document.createElementNS(svg.namespaceURI, 'text');
      svg.setAttribute('viewBox', '0 0 120 40');
      note.setAttribute('x', '60');
      note.setAttribute('y', '24');
      note.textContent = 'Unavailable';
      svg.append(note);
    }
  }
  el('text-error').textContent = error;
  input('add-text').disabled = !value || Boolean(error);
}
el('text-form').oninput = () => void previewLettering();
el('text-form').onsubmit = (event) => {
  event.preventDefault();
  const value = input('sign-text').value.trim();
  if (!value) {
    el('text-error').textContent = 'Enter a letter or number to add.';
    return;
  }
  try {
    if (!textDialog.open) return;
    const tubes = lettering(value, brush, chosenStyle());
    if (!tubes.length) {
      el('text-error').textContent = 'Enter visible characters.';
      return;
    }
    for (const t of tubes)
      t.points = t.points.map(([x, y]) => [x + textAnchor[0], y + textAnchor[1]]);
    project.tubes.push(...tubes);
    multiIds.clear();
    selected = selectionId(tubes[0]);
    setMode('select');
    rebuild();
    sync();
    recordEdit();
    textDialog.close();
  } catch (error) {
    el('text-error').textContent =
      error instanceof Error ? error.message : 'Could not load lettering.';
  }
};
el<HTMLSelectElement>('svg-style').onchange = () => {
  const style = el<HTMLSelectElement>('svg-style').value === 'outline' ? 'outline' : 'solid';
  for (const member of selectedTubes()) if (member.holes) member.svgStyle = style;
  if (style === 'outline' && current()?.svgBorder) selected = selectedGroupId();
  sync();
  rebuild();
  recordEdit();
};
function deleteSelection() {
  if (multiIds.size) {
    project.tubes = project.tubes.filter((t) => !multiIds.has(selectionId(t)));
    multiIds.clear();
  } else {
    if (!current()) return;
    project.tubes = project.tubes.filter((t) => !matchesSelection(t));
  }
  selected = null;
  sync();
  rebuild();
  recordEdit();
}
el('delete').onclick = deleteSelection;
el('make-group').onclick = () => {
  if (multiIds.size < 2) return;
  const id = crypto.randomUUID();
  for (const t of project.tubes)
    if (multiIds.has(selectionId(t))) t.groups = [...(t.groups ?? []), id];
  multiIds.clear();
  selected = id;
  setMode('select');
  rebuild();
  recordEdit();
};
function ungroupLayer(id: string) {
  const promoted = new Set<string>();
  for (const t of project.tubes) {
    if (!t.groups?.includes(id)) continue;
    t.groups = t.groups.filter((group) => group !== id);
    if (!t.groups.length) delete t.groups;
    if (t.textGroup?.id === id) delete t.textGroup;
    promoted.add(selectionId(t));
  }
  if (!promoted.size) return;
  multiIds.clear();
  selected = promoted.size === 1 ? [...promoted][0] : null;
  if (promoted.size > 1) for (const key of promoted) multiIds.add(key);
  setMode('select');
  rebuild();
  recordEdit();
}
el('ungroup').onclick = () => {
  if (selected) ungroupLayer(selected);
};
el('duplicate').onclick = () => {
  const members = selectedTubes();
  if (!members.length) return;
  const ids = new Map<string, string>();
  const copyId = (id: string) => {
    if (!ids.has(id)) ids.set(id, crypto.randomUUID());
    return ids.get(id)!;
  };
  const copies = members.map((t): Tube => ({
    ...structuredClone(t),
    id: crypto.randomUUID(),
    groupId: t.groupId && copyId(t.groupId),
    groups: t.groups?.map(copyId),
    textGroup: t.textGroup && { ...t.textGroup, id: copyId(t.textGroup.id) },
    ...offsetGeometry(t, 0.15, -0.15),
  }));
  project.tubes.push(...copies);
  const keys = new Set(copies.map(selectionId));
  multiIds.clear();
  if (keys.size > 1) {
    selected = null;
    for (const key of keys) multiIds.add(key);
  } else selected = [...keys][0];
  sync();
  rebuild();
  recordEdit();
};
el('undo').onclick = () => stepHistory(-1);
el('redo').onclick = () => stepHistory(1);
// Help: keyboard shortcuts and how to drive the editor with an agent.
const helpDialog = el<HTMLDialogElement>('help-dialog');
function showHelpTab(agents: boolean) {
  el('help-tab-keys').setAttribute('aria-selected', String(!agents));
  el('help-tab-agents').setAttribute('aria-selected', String(agents));
  el('help-keys').hidden = agents;
  el('help-agents').hidden = !agents;
}
function openHelp(agents = false) {
  if (helpDialog.open) return;
  for (const popover of document.querySelectorAll<HTMLElement>(':popover-open'))
    popover.hidePopover();
  showHelpTab(agents);
  helpDialog.showModal();
}
el('help-tab-keys').onclick = () => showHelpTab(false);
el('help-tab-agents').onclick = () => showHelpTab(true);
for (const button of document.querySelectorAll<HTMLElement>('[data-help]'))
  button.onclick = () => openHelp();
helpDialog.addEventListener('click', (event) => {
  if (event.target === helpDialog) helpDialog.close();
});
document.addEventListener('keydown', (event) => {
  if (
    event.key !== '?' ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    event.isComposing ||
    document.querySelector('dialog[open]')
  )
    return;
  const target = event.target;
  if (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest('textarea,input:not([type=range]):not([type=color]),select'))
  )
    return;
  event.preventDefault();
  openHelp();
});
document.addEventListener('keydown', (event) => {
  if (
    textDialog.open ||
    el('editor').hidden ||
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey
  )
    return;
  if (
    event.key === 'Escape' &&
    !event.ctrlKey &&
    !event.metaKey &&
    !document.querySelector('dialog[open],:popover-open')
  ) {
    if (!scenePanel.inert) setSceneOpen(false);
    else activateOrbit();
    return;
  }
  const target = event.target;
  if (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest('textarea,input:not([type=range]):not([type=color])'))
  )
    return;
  // Enter retypes the selected text right on the sign.
  if (event.key === 'Enter' && mode === 'select' && !event.metaKey && !event.ctrlKey) {
    const text = current()?.textGroup;
    if (
      text &&
      selectedTubes().every((t) => t.textGroup?.id === text.id) &&
      editTextGroup(text.id)
    ) {
      event.preventDefault();
      return;
    }
  }
  if (!event.metaKey && !event.ctrlKey) {
    // Single-key tools, as listed in the help dialog.
    const tool =
      !event.shiftKey && !event.repeat && !document.querySelector('dialog[open]')
        ? event.key.toLowerCase()
        : '';
    const actions: Record<string, () => void> = {
      v: () => setMode('select'),
      d: () => setMode('draw'),
      t: () => setMode('text'),
      o: activateOrbit,
      s: () => setView(!shaping),
      p: () => el('power').click(),
    };
    if (actions[tool] && !(target instanceof Element && target.closest('select'))) {
      event.preventDefault();
      actions[tool]();
      return;
    }
    if (
      (event.key === 'Delete' || event.key === 'Backspace') &&
      !event.shiftKey &&
      !textDialog.open &&
      (current() || multiIds.size)
    ) {
      if (target instanceof Element && target.closest('input,select,textarea')) return;
      event.preventDefault();
      if (!event.repeat) deleteSelection();
    }
    return;
  }
  const key = event.key.toLowerCase();
  if (key === 'a' && !event.shiftKey && project.tubes.length) {
    event.preventDefault();
    setMode('select');
    selectObjects(new Set(project.tubes.map(selectionId)));
    return;
  }
  if (key === 'g' && !textDialog.open) {
    const action = event.shiftKey ? el('ungroup') : el('make-group');
    if (event.shiftKey ? current()?.groups?.length : multiIds.size > 1) {
      event.preventDefault();
      if (!event.repeat) action.click();
    }
    return;
  }
  const redo = (key === 'z' && event.shiftKey) || (key === 'y' && event.ctrlKey && !event.shiftKey);
  if (key !== 'z' && !redo) return;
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
el('zoom-in').onclick = () => setCameraDistance(cameraDistance() / 1.25);
el('zoom-out').onclick = () => setCameraDistance(cameraDistance() * 1.25);
function bindPointer() {
  const c = renderer.domElement,
    ray = new THREE.Raycaster(),
    plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  let active: Tube | null = null;
  let start: THREE.Vector3 | null = null;
  let originals: { tube: Tube; geometry: Pick<Tube, 'points' | 'holes'> }[] = [];
  // A double click on the canvas should never select page text.
  c.addEventListener('mousedown', (e) => {
    if (e.detail > 1) e.preventDefault();
  });
  c.ondblclick = (e) => {
    const text = current()?.textGroup;
    if (mode === 'select' && text && selectedTubes().every((t) => t.textGroup?.id === text.id))
      if (editTextGroup(text.id)) return;
    // The gaps between letters belong to the text too.
    const p = mode === 'select' && inlineText ? point(e as PointerEvent) : null;
    const hit = p && textGroupAt(p.x, p.y);
    if (hit && editTextGroup(hit)) return;
    if (mode === 'select' && current()?.smoothing !== undefined) setView(true);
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
  const draftSurface = document.querySelector<SVGSVGElement>('#draft')!;
  for (const surface of [c, draftSurface]) {
    let cancelMulti: () => void;
    bindZoom(surface, {
      distance: cameraDistance,
      setDistance: setCameraDistance,
      nativeOrbit: () => surface === c && mode === 'orbit',
      placingText: () => mode === 'text',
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
          ids = [...multiIds],
          historyMulti = edits[cursor]?.multi,
          historySelection = edits[cursor]?.selection;
        return () => {
          cancelMulti();
          drawingTubeId = null;
          active = null;
          start = null;
          originals = [];
          draft.cancel();
          multiIds.clear();
          for (const id of ids) multiIds.add(id);
          project = saved;
          selected = selection;
          if (edits[cursor]) {
            edits[cursor].selection = historySelection ?? null;
            edits[cursor].multi = historyMulti;
          }
          c.style.cursor = '';
          sync();
          rebuild();
        };
      },
    });
    cancelMulti = bindMultiSelect(surface, {
      enabled: () => mode === 'select',
      selection: selectionKeys,
      select: selectObjects,
      tubes: () => project.tubes,
      marquee: el('selection-marquee'),
      crossing: (rect) => {
        const projection = new THREE.Matrix4();
        if (surface === draftSurface) {
          const m = draftSurface.getScreenCTM()!;
          projection.set(m.a, -m.c, 0, m.e, m.b, -m.d, 0, m.f, 0, 0, 0, 0, 0, 0, 0, 1);
        } else {
          const { width, height, left, top } = c.getBoundingClientRect();
          projection.set(
            width / 2,
            0,
            0,
            left + width / 2,
            0,
            -height / 2,
            0,
            top + height / 2,
            0,
            0,
            1,
            0,
            0,
            0,
            0,
            1,
          );
          projection.multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
        }
        group.updateMatrixWorld(true);
        return crossingObjects(group, projection, rect);
      },
      hit: (e) => {
        if (surface === c) return cast(e).intersectObjects(group.children)[0]?.object.userData.id;
        const id = draftHit(draftSurface, e, project.tubes).dataset.tube;
        const t = project.tubes.find((t) => t.id === id);
        return t && selectionId(t);
      },
      point: (e, depth) => {
        if (surface === draftSurface) return draft.point(e);
        const p = point(e, depth);
        return p ? [p.x, p.y] : null;
      },
      moved: rebuild,
      commit: recordEdit,
    });
  }
  c.addEventListener('pointerdown', (e) => {
    if (mode === 'orbit' || e.button !== 0 || !e.isPrimary) return;
    const p = point(e);
    if (!p) return;
    if (mode === 'text') {
      beginText([p.x, p.y]);
      return;
    }
    c.setPointerCapture(e.pointerId);
    if (mode === 'draw') {
      active = beginStroke([p.x, p.y]);
      rebuild();
    } else {
      const hit = cast(e).intersectObjects(group.children)[0];
      selected = hit?.object.userData.id || null;
      rememberSingle(selected);
      active = current() || null;
      if (active) {
        start = point(e, active.depth);
        originals = selectedTubes().map((tube) => ({
          tube,
          geometry: { points: tube.points, holes: tube.holes },
        }));
      }
      sync();
    }
  });
  c.addEventListener('pointermove', (e) => {
    if (!active) {
      if (mode === 'select')
        c.style.cursor = cast(e).intersectObjects(group.children).length ? 'grab' : '';
      return;
    }
    if (mode === 'select') c.style.cursor = 'grabbing';
    const p = point(e, active.depth);
    if (!p) return;
    if (mode === 'draw') {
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
      for (const { tube, geometry } of originals)
        Object.assign(tube, offsetGeometry(geometry, dx, dy));
    }
    rebuild();
  });
  const finish = () => {
    c.style.cursor = mode === 'select' && active ? 'grab' : '';
    if (active) {
      finishStroke();
      recordEdit();
    }
    active = null;
    start = null;
    originals = [];
    sync();
  };
  c.addEventListener('pointerup', finish);
  c.addEventListener('pointercancel', finish);
}
function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// Render a still of the visible stage. The live canvas can be smaller (the
// Shape preview) or wider (under the scene drawer) than what the person sees.
// Stills show the sign at full power unless a moment in the loop is asked for.
function renderStill<T>(read: (canvas: HTMLCanvasElement) => T, time: number | null = null): T {
  const size = renderer.getSize(new THREE.Vector2());
  const stage = el('viewport');
  const resize = (width: number, height: number) => {
    renderer.setSize(width, height, false);
    composer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  camera.clearViewOffset();
  viewShift = 0;
  try {
    resize(stage.clientWidth, stage.clientHeight);
    applyLevels(time);
    composer.render();
    return read(renderer.domElement);
  } finally {
    resize(size.x, size.y);
    scaleHalo();
    viewShift = NaN;
  }
}
el('png').onclick = () => {
  renderStill((canvas) =>
    canvas.toBlob((blob) => {
      if (blob) save(blob, fileName('png'));
    }),
  );
};
// Render the loop offline at an exact size and frame rate. Matching the view
// keeps what the stage shows; a fixed size frames the sign with some margin.
const videoFps = 30;
const canEncodeVideo = () => typeof VideoEncoder !== 'undefined';
const gifFps = 20,
  gifSide = 540;
const even = (n: number) => Math.max(2, 2 * Math.round(n / 2));
function videoSize(size: string): [number, number] {
  if (size !== 'view') {
    const [w, h] = size.split('x').map(Number);
    return [w, h];
  }
  const stage = el('viewport');
  const scale = 1920 / Math.max(stage.clientWidth, stage.clientHeight, 1);
  return [even(stage.clientWidth * scale), even(stage.clientHeight * scale)];
}
async function exportVideo({
  format = 'mp4',
  size = 'view',
  repeats = 1,
  progress = () => {},
  signal = new AbortController().signal,
}: {
  format?: 'mp4' | 'gif';
  size?: string;
  repeats?: number;
  progress?: (done: number) => void;
  signal?: AbortSignal;
}) {
  if (format === 'mp4' && !canEncodeVideo())
    throw new Error('This browser cannot encode video. Export a GIF instead.');
  let [width, height] = videoSize(size);
  if (format === 'gif') {
    // Keep GIFs small enough to share: the long side at most 540 pixels.
    const scale = Math.min(1, gifSide / Math.max(width, height));
    width = even(width * scale);
    height = even(height * scale);
  }
  const gif = format === 'gif';
  const fps = gif ? gifFps : videoFps;
  // A GIF loops forever on its own, so it holds one loop.
  const frames =
    Math.round(loopPeriod() * fps) * (gif ? 1 : Math.max(1, Math.min(3, Math.round(repeats))));
  return offscreen(width, height, size !== 'view', async (canvas) => {
    const encode = gif
      ? (await import('./gif-export')).encodeGif
      : (await import('./video-export')).encodeLoop;
    const result = await encode({
      canvas,
      fps,
      frames,
      signal,
      progress,
      render: (time) => {
        applyLevels(time);
        composer.render();
      },
    });
    return { ...result, width, height, seconds: frames / fps };
  });
}
const loopPeriod = () =>
  animates(project) ? (project.animation?.period ?? defaultAnimation().period) : 2;
/**
 * Render at an exact size, off the visible stage, then put the view back.
 * `fit` frames the sign with some margin; otherwise the view's framing is kept.
 */
async function offscreen<T>(
  width: number,
  height: number,
  fit: boolean,
  run: (canvas: HTMLCanvasElement) => Promise<T>,
) {
  if (!renderer) throw new Error('3D renderer unavailable.');
  if (exporting) throw new Error('A video is already exporting.');
  const stage = el('viewport');
  const viewAspect = stage.clientWidth / Math.max(1, stage.clientHeight);
  const saved = {
    size: renderer.getSize(new THREE.Vector2()),
    ratio: renderer.getPixelRatio(),
    fov: camera.fov,
    aspect: camera.aspect,
  };
  exporting = true;
  camera.clearViewOffset();
  viewShift = 0;
  try {
    renderer.setPixelRatio(1);
    composer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    composer.setSize(width, height);
    camera.aspect = width / height;
    const halfFov = fit ? frameSign(camera.aspect) : 0;
    if (halfFov) camera.fov = 2 * THREE.MathUtils.radToDeg(halfFov);
    else if (camera.aspect < viewAspect)
      camera.fov =
        2 *
        THREE.MathUtils.radToDeg(
          Math.atan(
            (Math.tan(THREE.MathUtils.degToRad(saved.fov) / 2) * viewAspect) / camera.aspect,
          ),
        );
    camera.updateProjectionMatrix();
    scaleHalo();
    return await run(renderer.domElement);
  } finally {
    renderer.setPixelRatio(saved.ratio);
    composer.setPixelRatio(saved.ratio);
    renderer.setSize(saved.size.x, saved.size.y, false);
    composer.setSize(saved.size.x, saved.size.y);
    camera.fov = saved.fov;
    camera.aspect = saved.aspect;
    camera.updateProjectionMatrix();
    scaleHalo();
    viewShift = NaN;
    exporting = false;
  }
}

// Gallery previews: a still and one small loop of the sign, rendered by the
// real renderer and kept with the draft, so the gallery shows the sign as it
// actually looks rather than an approximation.
const previewSize: [number, number] = [720, 554];
let previewAbort: AbortController | null = null;
/** The moment in the loop when the most glass is lit, for the still frame. */
function brightestTime() {
  if (!animate || !powered) return null;
  const period = loopPeriod();
  let best = 0,
    most = -1;
  for (let i = 0; i < 32; i++) {
    const time = (i / 32) * period;
    let sum = 0;
    for (const level of animate.levels(time).values()) sum += level;
    if (sum > most) {
      most = sum;
      best = time;
    }
  }
  return best;
}
const canvasBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not capture a frame.'))),
      type,
      0.86,
    ),
  );
async function renderPreview(signal: AbortSignal) {
  const wall = project.wall === 'floating' ? undefined : wallMaterial(project.wall);
  if (wall && !wall.ready)
    await Promise.race([wall.loaded, new Promise((done) => setTimeout(done, 2500))]);
  signal.throwIfAborted();
  const [width, height] = previewSize;
  const moving = animates(project) && powered && canEncodeVideo();
  return offscreen(width, height, true, async (canvas) => {
    applyLevels(brightestTime());
    composer.render();
    const poster = await canvasBlob(canvas, 'image/webp');
    if (!moving) return { poster };
    const { encodeLoop } = await import('./video-export');
    const fps = videoFps;
    const { blob: video } = await encodeLoop({
      canvas,
      fps,
      frames: Math.round(loopPeriod() * fps),
      signal,
      progress: () => {},
      small: true,
      render: (time) => {
        applyLevels(time);
        composer.render();
      },
    });
    return { poster, video };
  });
}
/** Render a preview of the sign being left, if it's a saved draft, and keep it with the draft. */
function capturePreview() {
  if (!renderer || !project.tubes.length) return;
  const id = draftId,
    sign = project;
  previewAbort?.abort();
  const abort = (previewAbort = new AbortController());
  resetView();
  void (async () => {
    const saved = pendingDraft?.id === id || (await readDraft(id).then(Boolean, () => false));
    if (!saved || sign !== project || abort.signal.aborted) return;
    const rendered = Date.now();
    const preview = await renderPreview(abort.signal);
    await savePreview({ id, rendered, ...preview });
    if (!el('home').hidden) void renderSaved();
  })()
    .catch((error) => console.warn('preview failed', error))
    .finally(() => {
      if (previewAbort === abort) previewAbort = null;
    });
}
// Half the vertical field of view that fits the sign, with margin, at this
// aspect from the current camera distance. Zero when there is nothing to frame.
function frameSign(aspect: number) {
  let x = 0,
    y = 0;
  for (const t of project.tubes)
    for (const [px, py] of t.points) {
      x = Math.max(x, Math.abs(px) + t.radius);
      y = Math.max(y, Math.abs(py) + t.radius);
    }
  if (!x && !y) return 0;
  const margin = 1.3;
  return Math.atan((Math.max(y, x / aspect) * margin) / cameraDistance());
}
const fileName = (extension: string) =>
  (project.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'neon') +
  '.' +
  extension;
const videoDialog = el<HTMLDialogElement>('video-dialog');
let videoAbort: AbortController | null = null;
function openVideoDialog() {
  el('exports').hidePopover();
  el('animation-menu').hidePopover();
  if (!canEncodeVideo()) setChoice('video-format', 'gif');
  document.querySelector<HTMLInputElement>('input[name=video-format][value=mp4]')!.disabled =
    !canEncodeVideo();
  // Draw the View tile at the stage's own shape.
  const stage = el('viewport');
  el('view-frame').style.cssText = frameStyle(
    Math.max(1, stage.clientWidth),
    Math.max(1, stage.clientHeight),
  );
  describeVideo();
  el('video-progress').hidden = true;
  el('video-status').textContent = '';
  videoDialog.showModal();
}
function describeVideo() {
  const gif = choice('video-format') === 'gif';
  const period = project.animation?.period ?? defaultAnimation().period;
  el('video-repeats-row').hidden = gif;
  el('video-note').textContent = !animates(project)
    ? 'This sign isn’t animated, so the video holds still. Choose an effect under Animate first.'
    : gif
      ? 'One ' +
        period +
        ' second loop at ' +
        gifFps +
        ' frames a second, up to ' +
        gifSide +
        ' pixels. GIF has 256 colors, so soft glow shows some banding.'
      : 'A ' +
        period +
        ' second loop at ' +
        videoFps +
        ' frames a second.' +
        (canEncodeVideo() ? '' : ' This browser can’t encode MP4, so only GIF is available.');
}
el('video-format').onchange = describeVideo;
el('video').onclick = openVideoDialog;
el('anim-video').onclick = openVideoDialog;
el('video-cancel').onclick = () => {
  if (videoAbort) videoAbort.abort();
  else videoDialog.close();
};
videoDialog.oncancel = (event) => {
  if (videoAbort) {
    event.preventDefault();
    videoAbort.abort();
  }
};
el('video-form').onsubmit = async (event) => {
  event.preventDefault();
  if (videoAbort) return;
  const progressBar = el<HTMLProgressElement>('video-progress');
  const start = el<HTMLButtonElement>('video-start');
  videoAbort = new AbortController();
  start.disabled = true;
  progressBar.hidden = false;
  progressBar.value = 0;
  el('video-status').textContent = 'Rendering…';
  try {
    const video = await exportVideo({
      format: choice('video-format') === 'gif' ? 'gif' : 'mp4',
      size: choice('video-size'),
      repeats: Number(choice('video-repeats')),
      signal: videoAbort.signal,
      progress: (done) => {
        progressBar.value = done;
      },
    });
    save(video.blob, fileName(video.extension));
    videoDialog.close();
  } catch (error) {
    el('video-status').textContent = videoAbort.signal.aborted
      ? 'Export canceled.'
      : 'Export failed: ' + (error instanceof Error ? error.message : String(error));
  } finally {
    videoAbort = null;
    start.disabled = false;
    progressBar.hidden = true;
  }
};
el('json').onclick = () =>
  save(
    new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' }),
    fileName('json'),
  );
el('glb').onclick = () => {
  new GLTFExporter().parse(
    group,
    (r) => {
      if (r instanceof ArrayBuffer)
        save(new Blob([r], { type: 'model/gltf-binary' }), fileName('glb'));
    },
    (e) => {
      el('status').textContent = String(e);
    },
    { binary: true },
  );
};

const webMcp = registerWebMcp({
  ensureEditor: () => {
    if (el('editor').hidden) startFresh();
  },
  editing: () => !el('editor').hidden,
  project: () => project,
  brush: () => ({ ...brush }),
  powered: () => powered,
  setPowered: (on) => {
    powered = on;
    el('power').setAttribute('aria-pressed', String(on));
  },
  scene: () =>
    Object.fromEntries(sceneControls.map((id) => [id, num(id)])) as Record<
      (typeof sceneControls)[number],
      number
    >,
  setScene: (id, value) => {
    input(id).value = String(value);
  },
  commit: (select) => {
    if (select) {
      multiIds.clear();
      selected = select.length === 1 ? select[0] : null;
      if (select.length > 1) for (const id of select) multiIds.add(id);
      setMode(select.length ? 'select' : shaping ? 'select' : 'orbit');
    }
    sync();
    rebuild();
    recordEdit();
  },
  openPreset: (slug) => {
    const preset = presets.find((item) => item.slug === slug)!;
    history.pushState(null, '', routeUrl(slug));
    openStarter(preset);
  },
  load: (p) => {
    history.pushState(null, '', routeUrl());
    open(p);
    autosave(edits[cursor].state);
  },
  undo: () => stepHistory(-1),
  redo: () => stepHistory(1),
  exportVideo: async (options) => {
    const video = await exportVideo(options);
    const name = fileName(video.extension);
    save(video.blob, name);
    return {
      file: name,
      type: video.blob.type,
      bytes: video.blob.size,
      width: video.width,
      height: video.height,
      seconds: video.seconds,
    };
  },
  snapshot: (maxSide, time) =>
    new Promise((resolve, reject) => {
      if (!renderer) {
        reject(new Error('3D renderer unavailable.'));
        return;
      }
      try {
        resolve(
          renderStill((source) => {
            const scale = Math.min(1, maxSide / Math.max(source.width, source.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(source.width * scale));
            canvas.height = Math.max(1, Math.round(source.height * scale));
            canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height);
            return canvas.toDataURL('image/jpeg', 0.85);
          }, time ?? null),
        );
      } catch (error) {
        reject(error);
      }
    }),
});
el('agent-status').textContent = webMcp
  ? 'WebMCP is on in this browser, and Neon’s tools are ready for an agent.'
  : 'This browser doesn’t expose WebMCP yet, so start with step 1.';
el('agent-status').classList.toggle('ready', webMcp);
openFromUrl();

// Development only: lets scripts/render-starters.mjs render the open sign's
// gallery clip with the real renderer. Production builds drop this.
if (import.meta.env.DEV) {
  const dataUrl = (blob: Blob) =>
    new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(blob);
    });
  Object.assign(window, {
    neonStarters: presets.filter((preset) => preset.slug !== 'blank').map((preset) => preset.slug),
    neonRenderPreview: async () => {
      resetView();
      const preview = await renderPreview(new AbortController().signal);
      return {
        poster: await dataUrl(preview.poster),
        video: preview.video && (await dataUrl(preview.video)),
        type: preview.video?.type,
      };
    },
  });
}
