import type { Surface } from './walls';

/** Scene lighting that isn't part of the sign itself. */
export type Lighting = {
  /** Distance from the wall to the glass. */
  gap: number;
  /** Glow halo strength. */
  bloom: number;
  /** Ambient room light: low is late at night, high is a lit room. */
  room: number;
  /** Overall exposure. */
  exposure: number;
  /** How much neon light spills onto the wall. */
  spill: number;
};
export const defaultLighting: Lighting = {
  gap: 0.22,
  bloom: 0.65,
  room: 0.22,
  exposure: 1,
  spill: 1,
};

/** A named place to hang a sign: the wall it's on and how the room is lit. */
export type ScenePreset = {
  id: string;
  name: string;
  about: string;
  wall: Surface;
  lighting: Lighting;
};

export const scenePresets: ScenePreset[] = [
  {
    id: 'dive-bar',
    name: 'Dive bar',
    about: 'old brick in a dark room, with lots of glow on the wall',
    wall: 'brick',
    lighting: { gap: 0.22, bloom: 0.9, room: 0.1, exposure: 1, spill: 1.4 },
  },
  {
    id: 'shopfront',
    name: 'Shopfront',
    about: 'fluted glass in a shop window after dark',
    wall: 'glass',
    lighting: { gap: 0.3, bloom: 0.55, room: 0.16, exposure: 0.95, spill: 0.6 },
  },
  {
    id: 'gallery',
    name: 'Gallery',
    about: 'white marble in daylight, glass close to the wall',
    wall: 'marble',
    lighting: { gap: 0.16, bloom: 0.45, room: 0.62, exposure: 1.05, spill: 0.6 },
  },
  {
    id: 'lounge',
    name: 'Lounge',
    about: 'mahogany paneling, low and warm',
    wall: 'mahogany',
    lighting: { gap: 0.2, bloom: 0.8, room: 0.14, exposure: 1, spill: 1.2 },
  },
  {
    id: 'garage',
    name: 'Garage',
    about: 'brushed metal under shop lights',
    wall: 'metal',
    lighting: { gap: 0.26, bloom: 0.6, room: 0.4, exposure: 1, spill: 0.9 },
  },
  {
    id: 'garden',
    name: 'Garden',
    about: 'a plant wall at dusk',
    wall: 'plants',
    lighting: { gap: 0.24, bloom: 0.7, room: 0.26, exposure: 1.05, spill: 0.9 },
  },
  {
    id: 'after-hours',
    name: 'After hours',
    about: 'bare concrete with the room lights off',
    wall: 'concrete',
    lighting: { gap: 0.22, bloom: 1.1, room: 0.03, exposure: 1.1, spill: 1.6 },
  },
  {
    id: 'roadside',
    name: 'Roadside',
    about: 'a billboard at night, glass standing well off the board',
    wall: 'billboard',
    lighting: { gap: 0.5, bloom: 0.9, room: 0.08, exposure: 1, spill: 1.1 },
  },
  {
    id: 'studio',
    name: 'Studio',
    about: 'no wall, just the sign under even light',
    wall: 'floating',
    lighting: { ...defaultLighting },
  },
];

const near = (a: number, b: number) => Math.abs(a - b) < 1e-4;
/** The scene preset a wall and lighting already match, if any. */
export function matchingScene(wall: Surface, lighting: Lighting): ScenePreset | undefined {
  return scenePresets.find(
    (s) =>
      s.wall === wall &&
      (Object.keys(defaultLighting) as (keyof Lighting)[]).every((k) =>
        near(s.lighting[k], lighting[k]),
      ),
  );
}
