import { lettering } from './lettering';
import { offsetGeometry, tube, type Point, type Project, type Tube } from './model';
import type { AnimationPreset } from './animation';

const ring = (rx: number, ry: number, y = 0): Point[] =>
  Array.from({ length: 49 }, (_, i) => [
    rx * Math.cos((i * Math.PI) / 24),
    y + ry * Math.sin((i * Math.PI) / 24),
  ]);
const heart: Point[] = Array.from({ length: 65 }, (_, i) => {
  const t = (i * Math.PI) / 32;
  return [
    0.06 * 16 * Math.sin(t) ** 3,
    0.06 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)),
  ];
});
// Starters show off a different motion each, so the gallery has something to play.
const motion = (preset: AnimationPreset, period = 4, amount = 0.85) => ({
  preset,
  period,
  seed: 3,
  amount,
});
/** Scale tubes about the origin to `width`, then move them to (x, y). Lettering arrives centered on the origin. */
function fit(tubes: Tube[], width: number, x = 0, y = 0) {
  let left = Infinity,
    right = -Infinity;
  for (const t of tubes)
    for (const [px] of t.points) {
      left = Math.min(left, px);
      right = Math.max(right, px);
    }
  const scale = width / (right - left);
  for (const t of tubes) {
    t.points = t.points.map(([px, py]) => [px * scale + x, py * scale + y]);
    t.radius *= scale;
  }
  return tubes;
}
const look = (color: string, radius = 0.025, emission = 2.2) => ({
  color,
  radius,
  emission,
  depth: 0,
});
/** A closed rectangle with rounded, glass-blower corners. */
const frame = (w: number, h: number): Point[] => [
  [-w, -h],
  [w, -h],
  [w, h],
  [-w, h],
  [-w, -h],
];
export const blankProject = (): Project => ({ name: 'Untitled', wall: 'brick', tubes: [] });
function liveLaughLove(): Project {
  const brush = { color: '#ffdfa8', radius: 0.022, emission: 2, depth: 0 };
  const tubes: Tube[] = [];
  let top = 0;
  for (const word of ['Live', 'laugh', 'love']) {
    const line = lettering(word, brush, 'evening');
    const ys = line.flatMap((t) => t.points.map((p) => p[1]));
    const dy = top - Math.max(...ys);
    for (const t of line) tubes.push({ ...t, ...offsetGeometry(t, 0, dy) });
    top = dy + Math.min(...ys) - 0.2;
  }
  const height = -top - 0.2;
  const scale = 2.55 / height;
  for (const t of tubes) {
    t.points = t.points.map(([x, y]) => [x * scale, (y + height / 2) * scale]);
    t.radius *= scale;
  }
  return { name: 'Live laugh love', wall: 'plants', tubes, animation: motion('sequence', 5) };
}

function openSign(): Project {
  const word = fit(lettering('OPEN', look('#ff3d1f', 0.022, 2.2), 'outline'), 3.2);
  const border: Tube = {
    ...tube('Border', frame(2.1, 0.95), '#3d7dff'),
    radius: 0.03,
    emission: 2.2,
    bend: 'rounded',
    effect: 'chase',
  };
  return { name: 'Open', wall: 'glass', tubes: [...word, border], animation: motion('steady', 3) };
}
function closedSign(): Project {
  const sorry = fit(lettering('Sorry,', look('#ff4fae', 0.02), 'hershey'), 1.5, -0.7, 0.75);
  const closed = fit(
    lettering("we're closed", look('#ffd6a0', 0.022, 2), 'evening'),
    3.6,
    0.1,
    -0.35,
  );
  return {
    name: 'Closed',
    wall: 'mahogany',
    tubes: [...sorry, ...closed],
    animation: motion('flicker', 5, 0.6),
  };
}
function noVacancy(): Project {
  const no = fit(lettering('NO', look('#ff3d1f', 0.024, 2.2), 'outline'), 1.2, 0, 0.8);
  for (const t of no) t.effect = 'buzz';
  const vacancy = fit(lettering('VACANCY', look('#ffc23a', 0.024, 2), 'outline'), 3.6, 0, -0.3);
  const arrow = (name: string, points: Point[]): Tube => ({
    ...tube(name, points, '#3d7dff'),
    radius: 0.026,
    effect: 'chase',
  });
  const shaft = arrow('Arrow', [
    [-1.8, -1.3],
    [1.3, -1.3],
  ]);
  const head = {
    ...arrow('Arrow head', [
      [1.3, -1.06],
      [1.75, -1.3],
      [1.3, -1.54],
      [1.3, -1.06],
    ]),
    bend: 'rounded' as const,
  };
  return {
    name: 'No vacancy',
    wall: 'billboard',
    tubes: [...no, ...vacancy, shaft, head],
    animation: motion('steady', 4),
  };
}
function cocktails(): Project {
  const glass = (name: string, points: Point[], color = '#1fe3cf'): Tube => ({
    ...tube(
      name,
      points.map(([x, y]) => [x - 1.6, y]),
      color,
    ),
    radius: 0.026,
    emission: 2.2,
    bend: 'rounded',
  });
  const olive: Point[] = Array.from({ length: 33 }, (_, i) => [
    0.1 + 0.1 * Math.cos((i * Math.PI) / 16),
    0.58 + 0.1 * Math.sin((i * Math.PI) / 16),
  ]);
  const parts = [
    glass('Bowl', [
      [-0.62, 0.95],
      [0.62, 0.95],
      [0, 0.05],
      [-0.62, 0.95],
    ]),
    glass('Stem', [
      [0, 0.05],
      [0, -0.85],
    ]),
    glass('Foot', [
      [-0.42, -0.9],
      [0.42, -0.9],
    ]),
    { ...glass('Olive', olive, '#86ff2e'), bend: undefined, effect: 'pulse' as const },
  ];
  const word = fit(lettering('Cocktails', look('#ff4fae', 0.024), 'evening'), 2.8, 0.75, 0);
  return {
    name: 'Cocktails',
    wall: 'brick',
    tubes: [...parts, ...word],
    animation: motion('sequence', 5),
  };
}

/** A starter sign. `scene` names the scene preset it opens in; without one it gets the default lighting. */
export type Starter = {
  slug: string;
  name: string;
  description: string;
  scene?: string;
  create: () => Project;
};
export const presets: Starter[] = [
  {
    slug: 'electric-love',
    name: 'Electric Love',
    description: 'Floating pink glass',
    create: () => ({
      name: 'Electric Love',
      wall: 'floating',
      tubes: [tube('Heart', heart)],
      animation: motion('pulse', 3),
    }),
  },
  {
    slug: 'high-voltage',
    name: 'High Voltage',
    description: 'Gold and violet on concrete',
    create: () => ({
      name: 'High Voltage',
      wall: 'concrete',
      tubes: [
        {
          ...tube(
            'Bolt',
            [
              [0.2, 1],
              [-0.7, -0.1],
              [-0.1, -0.1],
              [-0.3, -1],
              [0.8, 0.2],
              [0.15, 0.2],
              [0.2, 1],
            ],
            '#ffd85a',
          ),
          bend: 'rounded',
        },
        tube('Frame', ring(1.3, 1.2), '#9670ff'),
      ],
      animation: motion('buzz'),
    }),
  },
  {
    slug: 'cosmic-diner',
    name: 'Cosmic Diner',
    description: 'Two-color orbital glass',
    create: () => ({
      name: 'Cosmic Diner',
      wall: 'brick',
      tubes: [
        tube('Planet', ring(0.7, 0.7), '#42dcff'),
        tube(
          'Orbit',
          ring(1.4, 0.25).map(([x, y]) => [x * 0.94 - y * 0.34, x * 0.34 + y * 0.94]),
          '#ff58ad',
        ),
      ],
      animation: motion('chase'),
    }),
  },
  {
    slug: 'live-laugh-love',
    name: 'Live laugh love',
    description: 'Evening Script on a plant wall',
    create: liveLaughLove,
  },
  {
    slug: 'open',
    name: 'Open',
    description: 'Red block letters in a shop window',
    scene: 'shopfront',
    create: openSign,
  },
  {
    slug: 'closed',
    name: 'Closed',
    description: 'A flickering script in the lounge',
    scene: 'lounge',
    create: closedSign,
  },
  {
    slug: 'no-vacancy',
    name: 'No vacancy',
    description: 'A roadside motel sign that buzzes',
    scene: 'roadside',
    create: noVacancy,
  },
  {
    slug: 'cocktails',
    name: 'Cocktails',
    description: 'Hot pink script and a martini on brick',
    scene: 'dive-bar',
    create: cocktails,
  },
  { slug: 'blank', name: 'Blank canvas', description: 'Start from scratch', create: blankProject },
];
