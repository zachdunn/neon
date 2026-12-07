export const surfaces = {
  brick: 'Brick',
  concrete: 'Concrete',
  marble: 'White marble',
  metal: 'Brushed metal',
  glass: 'Fluted glass',
  mahogany: 'Mahogany',
  plants: 'Plant wall',
  floating: 'Floating'
} as const;

export type Surface = keyof typeof surfaces;
export type WallFinish = Exclude<Surface, 'floating'>;

export function materialUrl(surface: WallFinish, map = 'color') {
  return import.meta.env.BASE_URL + 'materials/' + surface + '-' + map + '.jpg';
}
