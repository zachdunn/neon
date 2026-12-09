// WebMCP tools let a browser agent read and edit the open sign directly.
// Spec: https://webmachinelearning.github.io/webmcp/ (draft, origin trial in Chrome).
import {
  lettering,
  selectionId,
  tube,
  presets,
  svgTubes,
  animationPresets,
  animationLimits,
  defaultAnimation,
  tubeStyles,
  matchingTubeStyle,
  scenePresets,
  matchingScene,
  type Animation,
  type AnimationPreset,
  type LetterStyle,
  type Point,
  type Project,
  type Tube,
} from '@neon-signs/sign';
import { surfaces, type Surface } from './surfaces';

type ToolAnnotations = {
  readOnlyHint?: boolean;
  untrustedContentHint?: boolean;
  consequentialHint?: boolean;
};
type ModelContextTool = {
  name: string;
  title?: string;
  description: string;
  inputSchema?: object;
  annotations?: ToolAnnotations;
  execute: (input: any, options?: { signal?: AbortSignal }) => unknown;
};
type ModelContext = {
  registerTool(tool: ModelContextTool, options?: { signal?: AbortSignal }): unknown;
};
declare global {
  interface Document {
    modelContext?: ModelContext;
  }
  interface Navigator {
    modelContext?: ModelContext;
  }
}

type Brush = Pick<Tube, 'color' | 'radius' | 'emission' | 'depth'>;
export type SceneSetting = 'gap' | 'spill' | 'bloom' | 'room' | 'exposure';
export type EditorBridge = {
  /** Opens a blank sign when the gallery is showing, so edits have a target. */
  ensureEditor(): void;
  editing(): boolean;
  project(): Project;
  brush(): Brush;
  powered(): boolean;
  setPowered(on: boolean): void;
  scene(): Record<SceneSetting, number>;
  setScene(id: SceneSetting, value: number): void;
  /** Rebuilds the scene, records an undo step and autosaves. */
  commit(select?: string[]): void;
  openPreset(slug: string): void;
  load(project: Project): void;
  undo(): boolean;
  redo(): boolean;
  /** A JPEG data URL. Full power, or the animation at `time` seconds. */
  snapshot(maxSide: number, time?: number): Promise<string>;
  /** Renders the animation loop to a video and downloads it. */
  exportVideo(options: {
    format: 'mp4' | 'gif';
    size: VideoSize;
    repeats: number;
    signal?: AbortSignal;
  }): Promise<{
    file: string;
    type: string;
    bytes: number;
    width: number;
    height: number;
    seconds: number;
  }>;
};
const videoSizes = ['view', '1080x1080', '1080x1920', '1920x1080'] as const;
type VideoSize = (typeof videoSizes)[number];
const effects = animationPresets.map((p) => p.id);

function validAnimation(value: any, base: Animation = defaultAnimation()): Animation | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'object') fail('animation must be an object.');
  const preset = (value.preset ?? base.preset) as AnimationPreset;
  if (!effects.includes(preset))
    fail('animation.preset must be one of ' + effects.join(', ') + '.');
  if (preset === 'steady') return undefined;
  const number = (key: 'period' | 'amount' | 'seed') =>
    value[key] === undefined
      ? base[key]
      : clamp(finite(value[key], 'animation.' + key), [
          animationLimits[key].min,
          animationLimits[key].max,
        ]);
  return {
    preset,
    period: number('period'),
    seed: Math.round(number('seed')),
    amount: number('amount'),
  };
}

const walls = Object.keys(surfaces) as Surface[];
const styles: LetterStyle[] = ['evening', 'hershey', 'outline'];
const hex = /^#[0-9a-f]{6}$/i;
const scene = {
  gap: { min: 0.12, max: 0.7, about: 'distance from the wall to the glass' },
  bloom: { min: 0, max: 2, about: 'glow halo strength' },
  room: { min: 0, max: 1, about: 'ambient room light' },
  exposure: { min: 0.4, max: 2, about: 'overall exposure' },
  spill: { min: 0, max: 2, about: 'how much neon light spills onto the wall' },
} as const;
const limits = { radius: [0.008, 0.07], emission: [0, 5], depth: [-0.05, 0.5] } as const;
const coordinate = { type: 'number', minimum: -6, maximum: 6 };
const point = { type: 'array', items: coordinate, minItems: 2, maxItems: 2 };
const styleIds = tubeStyles.map((s) => s.id);
const appearance = {
  tubeStyle: {
    type: 'string',
    enum: styleIds,
    description:
      "A named tube look that sets color, radius, brightness and the object's own effect together; other fields here override it. Styles: " +
      tubeStyles
        .map((s) => s.id + ' (' + s.about + (s.effect ? ', ' + s.effect + ' effect' : '') + ')')
        .join(', ') +
      '.',
  },
  color: { type: 'string', pattern: hex.source, description: 'Glass color as #rrggbb.' },
  radius: {
    type: 'number',
    minimum: limits.radius[0],
    maximum: limits.radius[1],
    description: 'Tube radius in sign units. Default 0.025.',
  },
  emission: {
    type: 'number',
    minimum: limits.emission[0],
    maximum: limits.emission[1],
    description: 'Brightness. Default 2.',
  },
  depth: {
    type: 'number',
    minimum: limits.depth[0],
    maximum: limits.depth[1],
    description: 'Distance in front of the sign plane. Default 0.',
  },
};
const ids = {
  type: 'array',
  items: { type: 'string' },
  minItems: 1,
  description: 'Object ids from get_sign.',
};

const clamp = (x: number, [a, b]: readonly [number, number]) => Math.max(a, Math.min(b, x));
function fail(message: string): never {
  throw new Error(message);
}
function finite(value: unknown, name: string) {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(name + ' must be a number.');
  return value;
}
function checkPoint(value: unknown, name: string): Point {
  if (!Array.isArray(value) || value.length !== 2) fail(name + ' must be an [x, y] pair.');
  return [clamp(finite(value[0], name), [-6, 6]), clamp(finite(value[1], name), [-6, 6])];
}
function tubeStyle(input: { tubeStyle?: unknown }) {
  if (input.tubeStyle === undefined) return undefined;
  return (
    tubeStyles.find((s) => s.id === input.tubeStyle) ??
    fail('tubeStyle must be one of ' + styleIds.join(', ') + '.')
  );
}
function style(input: Partial<Brush> & { tubeStyle?: unknown }, base: Brush): Brush {
  const preset = tubeStyle(input);
  if (preset)
    base = { ...base, color: preset.color, radius: preset.radius, emission: preset.emission };
  if (input.color !== undefined && !(typeof input.color === 'string' && hex.test(input.color)))
    fail('color must look like #ff58ad.');
  return {
    color: (input.color ?? base.color).toLowerCase(),
    radius:
      input.radius === undefined
        ? base.radius
        : clamp(finite(input.radius, 'radius'), limits.radius),
    emission:
      input.emission === undefined
        ? base.emission
        : clamp(finite(input.emission, 'emission'), limits.emission),
    depth:
      input.depth === undefined ? base.depth : clamp(finite(input.depth, 'depth'), limits.depth),
  };
}
const round = (x: number) => Math.round(x * 1000) / 1000;
/** Give new tubes the effect of a tubeStyle, if it has one, and make sure the sign has loop settings for it. */
function styleEffect(project: Project, tubes: Tube[], input: { tubeStyle?: unknown }) {
  const effect = tubeStyle(input)?.effect;
  if (!effect) return;
  for (const t of tubes) t.effect = effect;
  if (effect !== 'steady' && !project.animation)
    project.animation = { ...defaultAnimation('steady') };
}

/** One entry per selectable object: a lone tube, a text line, an SVG or a manual group. */
function objects(project: Project) {
  const byId = new Map<string, Tube[]>();
  for (const t of project.tubes) {
    const id = selectionId(t);
    byId.set(id, [...(byId.get(id) ?? []), t]);
  }
  return [...byId].map(([id, members]) => {
    const first = members[0];
    let left = Infinity,
      right = -Infinity,
      bottom = Infinity,
      top = -Infinity;
    for (const t of members)
      for (const ring of [t.points, ...(t.holes ?? [])])
        for (const [x, y] of ring) {
          left = Math.min(left, x - t.radius);
          right = Math.max(right, x + t.radius);
          bottom = Math.min(bottom, y - t.radius);
          top = Math.max(top, y + t.radius);
        }
    const kind =
      first.groups?.at(-1) === id && first.textGroup?.id !== id
        ? 'group'
        : first.textGroup?.id === id
          ? 'text'
          : members.some((t) => t.holes || t.svgStyle)
            ? 'svg'
            : 'tube';
    return {
      id,
      kind,
      label: kind === 'text' ? first.textGroup!.label : kind === 'group' ? 'Group' : first.name,
      parts: members.length,
      colors: [...new Set(members.map((t) => t.color))],
      radius: round(first.radius),
      emission: round(first.emission),
      depth: round(first.depth),
      effect: first.effect ?? 'sign',
      ...(matchingTubeStyle(members) && { tubeStyle: matchingTubeStyle(members)!.id }),
      bounds: { left: round(left), right: round(right), bottom: round(bottom), top: round(top) },
    };
  });
}

function pick(project: Project, targets: unknown) {
  if (!Array.isArray(targets) || !targets.length)
    fail('Pass at least one object id from get_sign.');
  const wanted = new Set(targets.map(String));
  const known = new Set(project.tubes.map(selectionId));
  const missing = [...wanted].filter((id) => !known.has(id));
  if (missing.length)
    fail('Unknown object ids: ' + missing.join(', ') + '. Call get_sign for current ids.');
  return { wanted, members: project.tubes.filter((t) => wanted.has(selectionId(t))) };
}

function summary(bridge: EditorBridge) {
  if (!bridge.editing())
    return {
      editing: false,
      note: 'The gallery is open. Editing tools start a blank sign, or call open_preset.',
    };
  const project = bridge.project();
  return {
    editing: true,
    name: project.name,
    wall: project.wall,
    showMounts: project.showMounts !== false,
    powered: bridge.powered(),
    scene: bridge.scene(),
    ...(matchingScene(project.wall, bridge.scene()) && {
      scenePreset: matchingScene(project.wall, bridge.scene())!.id,
    }),
    animation: project.animation ?? { preset: 'steady' },
    objects: objects(project),
  };
}

function tools(bridge: EditorBridge): ModelContextTool[] {
  const edit = <T>(change: (project: Project) => T) => {
    bridge.ensureEditor();
    return change(bridge.project());
  };
  return [
    {
      name: 'get_sign',
      title: 'Read the sign',
      description:
        'Describe the open neon sign: name, wall finish, power, scene lighting and every object with its id, kind, colors, size and bounds. ' +
        'Coordinates are in sign units with the origin at the center, x to the right and y up. The wall spans x -3 to 3 and y -2 to 2; keep artwork inside about x ±2.7 and y ±1.7. Call this first and after edits.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      execute: () => summary(bridge),
    },
    {
      name: 'open_preset',
      title: 'Open a preset',
      description:
        "Replace the open sign with a fresh copy of a gallery preset. The current sign stays in the browser's saved signs. Presets: " +
        presets.map((p) => p.slug + ' (' + p.description + ')').join(', ') +
        '.',
      inputSchema: {
        type: 'object',
        properties: { slug: { type: 'string', enum: presets.map((p) => p.slug) } },
        required: ['slug'],
      },
      annotations: { consequentialHint: true },
      execute: ({ slug }) => {
        if (!presets.some((p) => p.slug === slug)) fail('Unknown preset ' + slug + '.');
        bridge.openPreset(slug);
        return summary(bridge);
      },
    },
    {
      name: 'add_text',
      title: 'Add neon lettering',
      description:
        'Set a line of text as neon tubes, centered on (x, y). Styles: evening (flowing script), hershey (classic single-stroke script) and outline (block letters traced as outlines). ' +
        'Text is about 4 units wide at most and returns one text object.',
      inputSchema: {
        type: 'object',
        properties: {
          text: { type: 'string', minLength: 1, maxLength: 80 },
          style: { type: 'string', enum: styles, default: 'evening' },
          x: { ...coordinate, default: 0 },
          y: { ...coordinate, default: 0 },
          ...appearance,
        },
        required: ['text'],
      },
      execute: (input) =>
        edit((project) => {
          const text = String(input.text ?? '').trim();
          if (!text) fail('text must contain visible characters.');
          if (text.length > 80) fail('Keep text to 80 characters or fewer.');
          const letterStyle: LetterStyle = input.style ?? 'evening';
          if (!styles.includes(letterStyle))
            fail('style must be one of ' + styles.join(', ') + '.');
          const [x, y] = checkPoint([input.x ?? 0, input.y ?? 0], 'x, y');
          const brush = style(input, bridge.brush());
          const tubes = lettering(text, brush, letterStyle);
          if (!tubes.length) fail('text must contain visible characters.');
          for (const t of tubes) {
            t.points = t.points.map(([px, py]) => [px + x, py + y]);
            // Lettering caps the radius to suit the glyph scale; honor an explicit request.
            if (input.radius !== undefined) t.radius = brush.radius;
          }
          styleEffect(project, tubes, input);
          project.tubes.push(...tubes);
          const id = selectionId(tubes[0]);
          bridge.commit([id]);
          return objects(project).find((o) => o.id === id);
        }),
    },
    {
      name: 'add_tube',
      title: 'Draw a tube',
      description:
        'Add one neon tube through a list of [x, y] points. The glass follows a smooth curve through the points, so sample curves every 0.05 to 0.1 units. ' +
        'Set closed to join the last point to the first. For closed shapes with straight sides, such as a lightning bolt or a frame, set corners to "bent" to get straight runs with tight glass-blower bends.',
      inputSchema: {
        type: 'object',
        properties: {
          points: { type: 'array', items: point, minItems: 2, maxItems: 2000 },
          closed: { type: 'boolean', default: false },
          corners: { type: 'string', enum: ['curved', 'bent'], default: 'curved' },
          name: { type: 'string', maxLength: 60 },
          ...appearance,
        },
        required: ['points'],
      },
      execute: (input) =>
        edit((project) => {
          if (!Array.isArray(input.points) || input.points.length < 2)
            fail('points needs at least two [x, y] pairs.');
          if (input.points.length > 2000) fail('Use 2000 points or fewer.');
          const points = input.points.map((p: unknown, i: number) =>
            checkPoint(p, 'points[' + i + ']'),
          );
          const closed = Boolean(input.closed);
          if (closed && points.length < 3) fail('A closed tube needs at least three points.');
          const [fx, fy] = points[0],
            [lx, ly] = points.at(-1)!;
          if (closed && (fx !== lx || fy !== ly)) points.push([fx, fy]);
          const created: Tube = {
            ...tube(String(input.name || 'Tube').slice(0, 60), points),
            ...style(input, bridge.brush()),
          };
          if (closed && input.corners === 'bent') created.bend = 'rounded';
          styleEffect(project, [created], input);
          project.tubes.push(created);
          bridge.commit([created.id]);
          return objects(project).find((o) => o.id === created.id);
        }),
    },
    {
      name: 'import_svg',
      title: 'Import SVG artwork',
      description:
        'Turn SVG markup into neon. Strokes become tubes and filled shapes become glowing faces, keeping their colors (black becomes the default pink). ' +
        'Text and clipped shapes must already be converted to paths. The artwork is centered on (x, y).',
      inputSchema: {
        type: 'object',
        properties: {
          svg: { type: 'string', maxLength: 256000, description: 'Complete <svg> markup.' },
          name: { type: 'string', maxLength: 60 },
          x: { ...coordinate, default: 0 },
          y: { ...coordinate, default: 0 },
        },
        required: ['svg'],
      },
      execute: (input) =>
        edit((project) => {
          const anchor = checkPoint([input.x ?? 0, input.y ?? 0], 'x, y');
          const tubes = svgTubes(
            String(input.svg ?? ''),
            String(input.name || 'SVG outline').slice(0, 60),
            anchor,
            bridge.brush(),
          );
          project.tubes.push(...tubes);
          const id = selectionId(tubes[0]);
          bridge.commit([id]);
          return objects(project).find((o) => o.id === id);
        }),
    },
    {
      name: 'update_objects',
      title: 'Restyle or move objects',
      description:
        'Change the color, radius, brightness, depth or animation effect of objects, or give them a named tubeStyle, and optionally move them by (dx, dy). Applies to every tube in each object. ' +
        "A tubeStyle without its own effect sets the objects back to the sign's effect unless you pass effect.",
      inputSchema: {
        type: 'object',
        properties: {
          ids,
          ...appearance,
          effect: {
            type: 'string',
            enum: [...effects, 'sign'],
            description:
              "This object's own animation effect, or sign to follow the sign's effect from set_animation. Use steady to hold one object still while the rest animates.",
          },
          dx: { type: 'number', minimum: -6, maximum: 6 },
          dy: { type: 'number', minimum: -6, maximum: 6 },
        },
        required: ['ids'],
      },
      execute: (input) =>
        edit((project) => {
          const { wanted, members } = pick(project, input.ids);
          const dx = input.dx === undefined ? 0 : finite(input.dx, 'dx'),
            dy = input.dy === undefined ? 0 : finite(input.dy, 'dy');
          const preset = tubeStyle(input);
          if (preset && input.effect === undefined)
            input = { ...input, effect: preset.effect ?? 'sign' };
          if (
            input.effect !== undefined &&
            input.effect !== 'sign' &&
            !effects.includes(input.effect)
          )
            fail('effect must be one of ' + [...effects, 'sign'].join(', ') + '.');
          if (
            input.effect !== undefined &&
            input.effect !== 'sign' &&
            input.effect !== 'steady' &&
            !project.animation
          )
            project.animation = { ...defaultAnimation('steady') };
          for (const t of members) {
            Object.assign(t, style(input, t));
            if (input.effect === 'sign') delete t.effect;
            else if (input.effect !== undefined) t.effect = input.effect;
            if (dx || dy) {
              const move = (ring: Point[]) => ring.map(([x, y]): Point => [x + dx, y + dy]);
              t.points = move(t.points);
              if (t.holes) t.holes = t.holes.map(move);
            }
          }
          bridge.commit([...wanted]);
          return objects(project).filter((o) => wanted.has(o.id));
        }),
    },
    {
      name: 'delete_objects',
      title: 'Delete objects',
      description: 'Remove objects from the sign. The user can undo this.',
      inputSchema: { type: 'object', properties: { ids }, required: ['ids'] },
      execute: (input) =>
        edit((project) => {
          const { wanted } = pick(project, input.ids);
          project.tubes = project.tubes.filter((t) => !wanted.has(selectionId(t)));
          bridge.commit([]);
          return { deleted: [...wanted], remaining: objects(project).length };
        }),
    },
    {
      name: 'set_scene',
      title: 'Set the wall and lighting',
      description:
        'Rename the sign, choose the wall it hangs on, switch the power, show or hide wall mounts, and tune scene lighting. ' +
        'A scenePreset sets the wall and all the lighting at once; wall and lighting fields override it. Scene presets: ' +
        scenePresets.map((s) => s.id + ' (' + s.about + ')').join(', ') +
        '. ' +
        'Walls: ' +
        walls.map((w) => w + ' (' + surfaces[w] + ')').join(', ') +
        '. Lighting: ' +
        Object.entries(scene)
          .map(([id, s]) => id + ' ' + s.min + ' to ' + s.max + ' (' + s.about + ')')
          .join(', ') +
        '.',
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 60 },
          scenePreset: { type: 'string', enum: scenePresets.map((s) => s.id) },
          wall: { type: 'string', enum: walls },
          powered: { type: 'boolean' },
          showMounts: { type: 'boolean' },
          ...Object.fromEntries(
            Object.entries(scene).map(([id, s]) => [
              id,
              { type: 'number', minimum: s.min, maximum: s.max, description: s.about },
            ]),
          ),
        },
      },
      execute: (input) =>
        edit((project) => {
          if (input.wall !== undefined && !walls.includes(input.wall))
            fail('wall must be one of ' + walls.join(', ') + '.');
          const preset =
            input.scenePreset === undefined
              ? undefined
              : (scenePresets.find((s) => s.id === input.scenePreset) ??
                fail(
                  'scenePreset must be one of ' + scenePresets.map((s) => s.id).join(', ') + '.',
                ));
          if (preset) {
            project.wall = preset.wall;
            for (const [id, value] of Object.entries(preset.lighting) as [SceneSetting, number][])
              bridge.setScene(id, value);
          }
          if (input.name !== undefined) {
            const name = String(input.name).trim().slice(0, 60);
            if (!name) fail('name cannot be empty.');
            project.name = name;
          }
          if (input.wall !== undefined) project.wall = input.wall;
          if (input.showMounts !== undefined) project.showMounts = Boolean(input.showMounts);
          if (input.powered !== undefined) bridge.setPowered(Boolean(input.powered));
          for (const [id, s] of Object.entries(scene) as [
            SceneSetting,
            { min: number; max: number },
          ][]) {
            if (input[id] !== undefined)
              bridge.setScene(id, clamp(finite(input[id], id), [s.min, s.max]));
          }
          bridge.commit();
          return summary(bridge);
        }),
    },
    {
      name: 'set_animation',
      title: 'Animate the sign',
      description:
        'Choose how the sign animates in a seamless loop: ' +
        animationPresets.map((p) => p.id + ' (' + p.about + ')').join(', ') +
        '. ' +
        'Parts are letters of a word, or whole objects. period is the loop length in seconds; amount is the effect strength from 0 to 1; ' +
        'seed picks which parts misbehave and when. Omitted fields keep their current values. Give one object its own effect with update_objects. Check a moment with render_image and time.',
      inputSchema: {
        type: 'object',
        properties: {
          preset: { type: 'string', enum: effects },
          period: {
            type: 'number',
            minimum: animationLimits.period.min,
            maximum: animationLimits.period.max,
            description: 'Loop length in seconds. Default 4.',
          },
          amount: {
            type: 'number',
            minimum: 0,
            maximum: 1,
            description: 'Effect strength. Default 0.8.',
          },
          seed: {
            type: 'integer',
            minimum: animationLimits.seed.min,
            maximum: animationLimits.seed.max,
          },
        },
      },
      execute: (input) =>
        edit((project) => {
          const animation = validAnimation(
            { ...input, preset: input.preset ?? project.animation?.preset ?? 'flicker' },
            project.animation ?? defaultAnimation(),
          );
          const ownEffects = project.tubes.some((t) => t.effect && t.effect !== 'steady');
          if (animation) project.animation = animation;
          else if (ownEffects)
            project.animation = {
              ...(project.animation ?? defaultAnimation()),
              ...validAnimation({ ...input, preset: 'flicker' }, project.animation),
              preset: 'steady',
            };
          else delete project.animation;
          bridge.commit();
          return summary(bridge);
        }),
    },
    {
      name: 'export_video',
      title: 'Export a video',
      description:
        "Render the animation loop to a video file (MP4, or WebM where the browser cannot encode H.264) or an animated GIF, and save it to the person's downloads. " +
        'GIFs hold one loop at 20 frames a second with the long side at most 540 pixels. ' +
        'Returns the file name, size and duration, not the video. Sizes: view matches the editor view, or 1080x1080, 1080x1920 or 1920x1080.',
      inputSchema: {
        type: 'object',
        properties: {
          format: { type: 'string', enum: ['mp4', 'gif'], default: 'mp4' },
          size: { type: 'string', enum: videoSizes, default: '1080x1080' },
          repeats: {
            type: 'integer',
            minimum: 1,
            maximum: 3,
            default: 1,
            description: 'How many times the loop plays in the file.',
          },
        },
      },
      annotations: { consequentialHint: true },
      execute: async ({ format, size, repeats }, options) => {
        if (format !== undefined && format !== 'mp4' && format !== 'gif')
          fail('format must be mp4 or gif.');
        if (!bridge.editing()) fail('No sign is open.');
        if (size !== undefined && !videoSizes.includes(size))
          fail('size must be one of ' + videoSizes.join(', ') + '.');
        return bridge.exportVideo({
          format: format ?? 'mp4',
          size: size ?? '1080x1080',
          repeats: clamp(Math.round(Number(repeats) || 1), [1, 3]),
          signal: options?.signal,
        });
      },
    },
    {
      name: 'undo',
      title: 'Undo or redo',
      description:
        'Step back through the editor history, or forward with redo set to true. Each tool call above is one step.',
      inputSchema: { type: 'object', properties: { redo: { type: 'boolean', default: false } } },
      execute: ({ redo }) => {
        if (!bridge.editing()) fail('No sign is open.');
        const moved = redo ? bridge.redo() : bridge.undo();
        return { moved, ...summary(bridge) };
      },
    },
    {
      name: 'export_project',
      title: 'Export the project',
      description:
        "Return the full project JSON, the same format as the editor's JSON export. Pass it to load_project to restore it later.",
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      execute: () => {
        if (!bridge.editing()) fail('No sign is open.');
        return bridge.project();
      },
    },
    {
      name: 'load_project',
      title: 'Load a project',
      description:
        "Open a project from JSON produced by export_project or the editor's JSON export. The current sign stays in the browser's saved signs.",
      inputSchema: {
        type: 'object',
        properties: {
          project: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              wall: { type: 'string', enum: walls },
              showMounts: { type: 'boolean' },
              tubes: { type: 'array', items: { type: 'object' } },
              animation: { type: 'object' },
            },
            required: ['name', 'wall', 'tubes'],
          },
        },
        required: ['project'],
      },
      annotations: { consequentialHint: true, untrustedContentHint: true },
      execute: ({ project }) => {
        bridge.load(validProject(project));
        return summary(bridge);
      },
    },
    {
      name: 'render_image',
      title: 'Render a picture',
      description:
        'Render the sign as it looks right now in the Light view and return a JPEG data URL, so you can check your work. ' +
        'Shows full power unless you pass time, the moment in the animation loop in seconds.',
      inputSchema: {
        type: 'object',
        properties: {
          maxSide: { type: 'integer', minimum: 256, maximum: 1600, default: 768 },
          time: { type: 'number', minimum: 0 },
        },
      },
      annotations: { readOnlyHint: true },
      execute: async ({ maxSide, time }) => {
        if (!bridge.editing()) fail('No sign is open.');
        const moment = time === undefined ? undefined : Math.max(0, finite(time, 'time'));
        return {
          image: await bridge.snapshot(
            Math.max(256, Math.min(1600, Number(maxSide) || 768)),
            moment,
          ),
        };
      },
    },
  ];
}

function validProject(value: any): Project {
  if (!value || typeof value !== 'object') fail('project must be an object.');
  if (!walls.includes(value.wall)) fail('project.wall must be one of ' + walls.join(', ') + '.');
  if (!Array.isArray(value.tubes)) fail('project.tubes must be an array.');
  if (value.tubes.length > 5000) fail('project has too many tubes.');
  const ring = (points: unknown, name: string) => {
    if (!Array.isArray(points) || points.length < 2) fail(name + ' needs at least two points.');
    return points.map((p, i) => checkPoint(p, name + '[' + i + ']'));
  };
  const tubes = value.tubes.map((t: any, i: number): Tube => {
    if (!t || typeof t !== 'object') fail('tubes[' + i + '] must be an object.');
    return {
      ...structuredClone(t),
      id: typeof t.id === 'string' && t.id ? t.id : crypto.randomUUID(),
      name: String(t.name ?? 'Tube'),
      points: ring(t.points, 'tubes[' + i + '].points'),
      ...(t.holes !== undefined && {
        holes: (Array.isArray(t.holes)
          ? t.holes
          : fail('tubes[' + i + '].holes must be an array.')
        ).map((h: unknown, j: number) => ring(h, 'tubes[' + i + '].holes[' + j + ']')),
      }),
      ...style(
        { ...t, tubeStyle: undefined },
        { color: '#ff58ad', radius: 0.025, emission: 2, depth: 0 },
      ),
      effect: effects.includes(t.effect) ? t.effect : undefined,
    };
  });
  const animation = validAnimation(value.animation);
  return {
    name: String(value.name || 'Untitled').slice(0, 60),
    wall: value.wall,
    ...(value.showMounts === false && { showMounts: false }),
    tubes,
    ...(animation && { animation }),
  };
}

/** Register the editor's tools. Returns whether this browser exposes WebMCP. */
export function registerWebMcp(bridge: EditorBridge) {
  const context = document.modelContext ?? navigator.modelContext;
  if (!context?.registerTool) return false;
  for (const tool of tools(bridge)) {
    try {
      void Promise.resolve(context.registerTool(tool)).catch((error) =>
        console.warn('WebMCP: could not register ' + tool.name, error),
      );
    } catch (error) {
      console.warn('WebMCP: could not register ' + tool.name, error);
    }
  }
  return true;
}
