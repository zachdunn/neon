import {lettering} from './lettering';
import {offsetGeometry,tube,type Point,type Project,type Tube} from './model';
import type {AnimationPreset} from './animation';

const ring=(rx:number,ry:number,y=0):Point[]=>Array.from({length:49},(_,i)=>[rx*Math.cos(i*Math.PI/24),y+ry*Math.sin(i*Math.PI/24)]);
const heart:Point[]=Array.from({length:65},(_,i)=>{const t=i*Math.PI/32;return [.06*16*Math.sin(t)**3,.06*(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t))]});
// Starters show off a different motion each, so the gallery has something to play.
const motion=(preset:AnimationPreset,period=4)=>({preset,period,seed:3,amount:.85});
export const blankProject=():Project=>({name:'Untitled',wall:'floating',tubes:[]});
function liveLaughLove():Project {
  const brush={color:'#ffdfa8',radius:.022,emission:2,depth:0};
  const tubes:Tube[]=[];
  let top=0;
  for(const word of ['Live','laugh','love']){
    const line=lettering(word,brush,'evening');
    const ys=line.flatMap(t=>t.points.map(p=>p[1]));
    const dy=top-Math.max(...ys);
    for(const t of line)tubes.push({...t,...offsetGeometry(t,0,dy)});
    top=dy+Math.min(...ys)-.20;
  }
  const height=-top-.20;
  const scale=2.55/height;
  for(const t of tubes){
    t.points=t.points.map(([x,y])=>[x*scale,(y+height/2)*scale]);
    t.radius*=scale;
  }
  return {name:'Live laugh love',wall:'plants',tubes,animation:motion('sequence',5)};
}

export const presets:{slug:string;name:string;description:string;create:()=>Project}[]=[
{slug:'electric-love',name:'Electric Love',description:'Floating pink glass',create:()=>({name:'Electric Love',wall:'floating',tubes:[tube('Heart',heart)],animation:motion('pulse',3)})},
{slug:'high-voltage',name:'High Voltage',description:'Gold and violet on concrete',create:()=>({name:'High Voltage',wall:'concrete',tubes:[{...tube('Bolt',[[.2,1],[-.7,-.1],[-.1,-.1],[-.3,-1],[.8,.2],[.15,.2],[.2,1]],'#ffd85a'),bend:'rounded'},tube('Frame',ring(1.3,1.2),'#9670ff')],animation:motion('buzz')})},
{slug:'cosmic-diner',name:'Cosmic Diner',description:'Two-color orbital glass',create:()=>({name:'Cosmic Diner',wall:'brick',tubes:[tube('Planet',ring(.7,.7),'#42dcff'),tube('Orbit',ring(1.4,.25).map(([x,y])=>[x*.94-y*.34,x*.34+y*.94]),'#ff58ad')],animation:motion('chase')})},
{slug:'live-laugh-love',name:'Live laugh love',description:'Evening Script on a plant wall',create:liveLaughLove},
{slug:'blank',name:'Blank canvas',description:'Start from scratch',create:blankProject}
];
