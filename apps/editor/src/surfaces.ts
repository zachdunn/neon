import type {WallFinish} from '@neon/sign';
export {surfaces, type Surface, type WallFinish} from '@neon/sign';

export function materialAsset(filename:string){
  return new URL(/* @vite-ignore */ '../materials/'+filename,import.meta.url).href;
}

export function materialUrl(surface: WallFinish, map = 'color') {
  return materialAsset(surface+'-'+map+'.jpg');
}
