import type {Surface} from './surfaces';
export type Point = [number,number];
export type Tube = {id:string; name:string; groupId?:string; groups?:string[]; textGroup?:{id:string;label:string}; points:Point[]; holes?:Point[][]; svgStyle?:'solid'|'outline'; svgBorder?:boolean; color:string; radius:number; emission:number; depth:number; bend?:"rounded"; smoothing?:number};
// Manual groups wrap existing objects, including glyphs and imported logos.
export const selectionId=(t:Tube)=>t.groups?.at(-1) ?? t.groupId ?? t.id;
// Filled faces store the outer contour in points and their cutouts in holes.
export function offsetGeometry(source: Pick<Tube,'points'|'holes'>, dx:number, dy:number) {
  const offset = (ring:Point[]) => ring.map(([x,y]):Point=>[x+dx,y+dy]);
  return {points:offset(source.points), ...(source.holes && {holes:source.holes.map(offset)})};
}
// Outlines are derived from the editable fill, so changing styles never
// discards cutouts or reconstructs the original shape from its glass tubes.
export function displayTubes(t:Tube):Tube[]{
  if(t.svgStyle!=='outline' || !t.holes)return [t];
  if(t.svgBorder)return []; // The SVG already supplies a tube for this edge.
  return [t.points,...t.holes].map(ring=>{
    const points:Point[]=[];
    for(let i=0;i<ring.length;i++){
      const a=ring[i-1],b=ring[i];
      if(a){
        const steps=Math.min(64,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.075));
        for(let j=1;j<steps;j++)points.push([a[0]+(b[0]-a[0])*j/steps,a[1]+(b[1]-a[1])*j/steps]);
      }
      points.push(b);
    }
    return {...t,points,holes:undefined};
  });
}
export type Project = {name:string; showMounts?:boolean; wall:Surface; tubes:Tube[]};
export function tube(name:string,points:Point[],color='#ff58ad'):Tube {return {id:crypto.randomUUID(),name,points,color,radius:.025,emission:2,depth:0}}
const ring=(rx:number,ry:number,y=0):Point[]=>Array.from({length:49},(_,i)=>[rx*Math.cos(i*Math.PI/24),y+ry*Math.sin(i*Math.PI/24)]);
const heart:Point[]=Array.from({length:65},(_,i)=>{const t=i*Math.PI/32;return [.06*16*Math.sin(t)**3,.06*(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t))]});
export const blankProject=():Project=>({name:'Untitled',wall:'floating',tubes:[]});
export const presets:{name:string;description:string;create:()=>Project}[]=[
{name:'Electric Love',description:'Floating pink glass',create:()=>({name:'Electric Love',wall:'floating',tubes:[tube('Heart',heart)]})},
{name:'High Voltage',description:'Gold and violet on concrete',create:()=>({name:'High Voltage',wall:'concrete',tubes:[{...tube('Bolt',[[.2,1],[-.7,-.1],[-.1,-.1],[-.3,-1],[.8,.2],[.15,.2],[.2,1]],'#ffd85a'),bend:'rounded'},tube('Frame',ring(1.3,1.2),'#9670ff')]})},
{name:'Cosmic Diner',description:'Two-color orbital glass',create:()=>({name:'Cosmic Diner',wall:'brick',tubes:[tube('Planet',ring(.7,.7),'#42dcff'),tube('Orbit',ring(1.4,.25).map(([x,y])=>[x*.94-y*.34,x*.34+y*.94]),'#ff58ad')]})},
{name:'Blank canvas',description:'Start from scratch',create:blankProject}
];