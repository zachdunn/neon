export type Point = [number, number];
export type Tube = {
  id: string;
  name: string;
  groupId?: string;
  points: Point[];
  color: string;
  radius: number;
  emission: number;
  depth: number;
  bend?: "rounded";
  smoothing?: number;
};
export type Project = {
  name: string;
  showMounts?: boolean;
  wall: "brick" | "concrete" | "floating";
  tubes: Tube[];
};
export function tube(name: string, points: Point[], color = "#ff58ad"): Tube {
  return { id: crypto.randomUUID(), name, points, color, radius: 0.025, emission: 2, depth: 0 };
}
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
export const presets: { name: string; description: string; create: () => Project }[] = [
  {
    name: "Electric Love",
    description: "Floating pink glass",
    create: () => ({ name: "Electric Love", wall: "floating", tubes: [tube("Heart", heart)] }),
  },
  {
    name: "High Voltage",
    description: "Gold and violet on concrete",
    create: () => ({
      name: "High Voltage",
      wall: "concrete",
      tubes: [
        {
          ...tube(
            "Bolt",
            [
              [0.2, 1],
              [-0.7, -0.1],
              [-0.1, -0.1],
              [-0.3, -1],
              [0.8, 0.2],
              [0.15, 0.2],
              [0.2, 1],
            ],
            "#ffd85a",
          ),
          bend: "rounded",
        },
        tube("Frame", ring(1.3, 1.2), "#9670ff"),
      ],
    }),
  },
  {
    name: "Cosmic Diner",
    description: "Two-color orbital glass",
    create: () => ({
      name: "Cosmic Diner",
      wall: "brick",
      tubes: [
        tube("Planet", ring(0.7, 0.7), "#42dcff"),
        tube(
          "Orbit",
          ring(1.4, 0.25).map(([x, y]) => [x * 0.94 - y * 0.34, x * 0.34 + y * 0.94]),
          "#ff58ad",
        ),
      ],
    }),
  },
  {
    name: "Blank canvas",
    description: "Start from scratch",
    create: () => ({ name: "Untitled", wall: "floating", tubes: [] }),
  },
];
