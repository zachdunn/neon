/** Wall finishes a sign can hang on, with their display names. */
export const surfaces = {
  brick: 'Brick',
  concrete: 'Concrete',
  marble: 'White marble',
  metal: 'Brushed metal',
  glass: 'Fluted glass',
  mahogany: 'Mahogany',
  billboard: 'Billboard',
  plants: 'Plant wall',
  floating: 'Floating',
} as const;

export type Surface = keyof typeof surfaces;
export type WallFinish = Exclude<Surface, 'floating'>;
