import type { Tube } from './model';
import type { AnimationPreset } from './animation';

/**
 * A named tube look. Real signs get their color from the gas in the tube,
 * the glass it's sealed in, or a phosphor coating inside the glass, so the
 * first styles are named for those. Applying a style sets the whole look:
 * color, glass radius, brightness and the tube's own animation effect.
 */
export type TubeStyle = {
  id: string;
  name: string;
  /** How the look is made, in a few words. */
  about: string;
  color: string;
  radius: number;
  emission: number;
  /** The tube's own effect. Without one, the tube follows the sign's animation. */
  effect?: AnimationPreset;
};

export const tubeStyles: TubeStyle[] = [
  {
    id: 'neon-red',
    name: 'Neon red',
    about: 'neon gas in clear glass, the classic orange red',
    color: '#ff3d1f',
    radius: 0.025,
    emission: 2.4,
  },
  {
    id: 'argon-blue',
    name: 'Argon blue',
    about: 'argon and mercury in clear glass, an electric blue',
    color: '#3d7dff',
    radius: 0.025,
    emission: 2.2,
  },
  {
    id: 'helium',
    name: 'Helium',
    about: 'helium in clear glass, a soft peach that is rare and pricey',
    color: '#ffb89a',
    radius: 0.025,
    emission: 1.8,
  },
  {
    id: 'xenon',
    name: 'Xenon',
    about: 'xenon in thin clear glass, a faint lavender',
    color: '#a596ff',
    radius: 0.018,
    emission: 1.4,
  },
  {
    id: 'neon-purple',
    name: 'Neon purple',
    about: 'neon gas in blue glass, a deep red violet',
    color: '#b33cff',
    radius: 0.025,
    emission: 2.2,
  },
  {
    id: 'hot-pink',
    name: 'Hot pink',
    about: 'pink phosphor coating, the bar sign favorite',
    color: '#ff4fae',
    radius: 0.025,
    emission: 2.2,
  },
  {
    id: 'warm-white',
    name: 'Warm white',
    about: 'warm phosphor coating, like a lit lamp',
    color: '#ffd6a0',
    radius: 0.025,
    emission: 2,
  },
  {
    id: 'snow-white',
    name: 'Snow white',
    about: 'cool phosphor coating, crisp and bright',
    color: '#eaf3ff',
    radius: 0.025,
    emission: 2.2,
  },
  {
    id: 'turquoise',
    name: 'Turquoise',
    about: 'turquoise phosphor coating',
    color: '#1fe3cf',
    radius: 0.025,
    emission: 2.2,
  },
  {
    id: 'canary',
    name: 'Canary',
    about: 'neon gas in yellow glass, a warm gold',
    color: '#ffc23a',
    radius: 0.025,
    emission: 2.2,
  },
  {
    id: 'uranium',
    name: 'Uranium',
    about: 'thick, radioactive green glass that glows hot and breathes',
    color: '#86ff2e',
    radius: 0.032,
    emission: 3.6,
    effect: 'pulse',
  },
  {
    id: 'dive-bar',
    name: 'Dive bar',
    about: 'a tired red tube that buzzes and cuts out',
    color: '#ff4a2a',
    radius: 0.025,
    emission: 1.3,
    effect: 'buzz',
  },
];

/** Give tubes a style's whole look. Returns whether any tube now runs its own effect. */
export function applyTubeStyle(tubes: Tube[], style: TubeStyle) {
  for (const t of tubes) {
    t.color = style.color;
    t.radius = style.radius;
    t.emission = style.emission;
    if (style.effect) t.effect = style.effect;
    else delete t.effect;
  }
  return !!style.effect && style.effect !== 'steady';
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-4;
/** The style every tube already has, if they all share one. */
export function matchingTubeStyle(
  tubes: Pick<Tube, 'color' | 'radius' | 'emission' | 'effect'>[],
): TubeStyle | undefined {
  if (!tubes.length) return undefined;
  return tubeStyles.find((s) =>
    tubes.every(
      (t) =>
        t.color.toLowerCase() === s.color &&
        near(t.radius, s.radius) &&
        near(t.emission, s.emission) &&
        (t.effect ?? undefined) === s.effect,
    ),
  );
}
