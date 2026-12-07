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

export function materialAsset(filename:string){
  return new URL(/* @vite-ignore */ '../materials/'+filename,import.meta.url).href;
}

export function materialUrl(surface: WallFinish, map = 'color') {
  return materialAsset(surface+'-'+map+'.jpg');
}
