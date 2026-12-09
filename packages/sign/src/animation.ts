import type {Tube} from './model';

// Animations are data on the sign, not keyframes. Brightness is a pure
// function of time that repeats exactly every `period` seconds, so a preview,
// a video export and an agent's still frame all agree, and loops close without
// a seam.
export type AnimationPreset='steady'|'flicker'|'buzz'|'sequence'|'pulse';
export type Animation={
  preset:AnimationPreset;
  /** Loop length in seconds. */
  period:number;
  /** Chooses which parts misbehave and when. */
  seed:number;
  /** Strength of the effect, from 0 to 1. */
  amount:number;
};

export const animationPresets:{id:AnimationPreset;name:string;about:string}[]=[
  {id:'steady',name:'Steady',about:'always on'},
  {id:'flicker',name:'Flicker',about:'a part or two stutters now and then'},
  {id:'buzz',name:'Buzz',about:'one part cuts out and struggles back on'},
  {id:'sequence',name:'Sequence',about:'parts light one by one from left to right, hold, then go dark'},
  {id:'pulse',name:'Pulse',about:'the whole sign breathes slowly'}
];
export const animationLimits={period:{min:1,max:12},amount:{min:0,max:1},seed:{min:0,max:9999}};
export const defaultAnimation=(preset:AnimationPreset='flicker'):Animation=>({preset,period:4,seed:1,amount:.8});
export const isAnimated=(a:Animation|undefined):a is Animation=>!!a && a.preset!=='steady';

// Integer hash to [0, 1). Stable across browsers, unlike Math.random.
function hash(...values:number[]){
  let h=0x9e3779b9;
  for(const v of values){
    h=Math.imul(h^(v|0),0x85ebca6b);
    h=(h^(h>>>13))>>>0;
    h=Math.imul(h,0xc2b2ae35);
    h=(h^(h>>>16))>>>0;
  }
  return h/4294967296;
}
const fract=(x:number)=>x-Math.floor(x);

// A part is what reads as one thing: a letter of a word, or an object.
const partKey=(t:Tube)=>t.groupId ?? t.groups?.at(-1) ?? t.id;

/**
 * Prepare an animation for a set of tubes. The returned function gives each
 * tube's brightness multiplier (0 to 1) at time `time` in seconds, keyed by
 * tube id.
 */
export function animator(tubes:Tube[],animation:Animation):(time:number)=>Map<string,number>{
  const keys=[...new Set(tubes.map(partKey))];
  const index=new Map(keys.map((k,i)=>[k,i]));
  // Left-to-right rank of each part, by its leftmost point.
  const left=keys.map(()=>Infinity);
  for(const t of tubes){
    const i=index.get(partKey(t))!;
    for(const [x] of t.points)left[i]=Math.min(left[i],x);
  }
  const order=keys.map((_,i)=>i).sort((a,b)=>left[a]-left[b]);
  const rank=new Array<number>(keys.length);
  order.forEach((part,r)=>rank[part]=r);
  const {seed,period}=animation;
  const amount=Math.min(1,Math.max(0,animation.amount));
  const level=partLevel(animation.preset,{seed,period,amount,count:keys.length,rank});
  return time=>{
    const phase=fract(time/period);
    const levels=keys.map((_,part)=>Math.min(1,Math.max(0,level(part,phase))));
    return new Map(tubes.map(t=>[t.id,levels[index.get(partKey(t))!]]));
  };
}

type Setup={seed:number;period:number;amount:number;count:number;rank:number[]};

// Parts with the lowest hash misbehave first, so at least one always does.
function victims(seed:number,count:number,share:number){
  const scored=Array.from({length:count},(_,i)=>({i,h:hash(seed,i,1)}));
  scored.sort((a,b)=>a.h-b.h);
  const n=Math.max(1,Math.round(count*share));
  return new Set(scored.slice(0,n).map(s=>s.i));
}

// Seconds since `start` (a phase in [0, 1)), wrapping across the loop's end.
const since=(phase:number,start:number,period:number)=>fract(phase-start)*period;

// Rapid irregular on and off, like a bad electrode, at about 25 steps a second.
const stutter=(seed:number,part:number,salt:number,seconds:number,dark:number)=>
  hash(seed,part,salt,Math.floor(seconds/.04))<.5?dark:1;

function partLevel(preset:AnimationPreset,{seed,period,amount,count,rank}:Setup):(part:number,phase:number)=>number{
  const dark=1-amount;
  switch(preset){
  case 'steady':return ()=>1;
  case 'pulse':
    // One breath per loop, never fully off.
    return (_,phase)=>1-amount*.65*(.5-.5*Math.cos(2*Math.PI*phase));
  case 'flicker':{
    const unsteady=victims(seed,count,.2);
    return (part,phase)=>{
      // A faint shimmer on every part, a whole number of cycles per loop.
      const cycles=Math.max(1,Math.round(period*(2+3*hash(seed,part,2))));
      const shimmer=1-amount*.05*(.5+.5*Math.sin(2*Math.PI*(cycles*phase+hash(seed,part,3))));
      if(!unsteady.has(part))return shimmer;
      const bursts=1+Math.floor(hash(seed,part,4)*Math.min(3,period/1.5));
      for(let b=0;b<bursts;b++){
        const start=(b+.15+.7*hash(seed,part,5,b))/bursts;
        const length=.18+.4*hash(seed,part,6,b);
        const s=since(phase,start,period);
        if(s<length)return stutter(seed,part,7+b,s,dark+(1-dark)*.15);
      }
      return shimmer;
    };
  }
  case 'buzz':{
    const [part0]=victims(seed,count,0);
    const start=hash(seed,8);
    // Sputter, drop out, then struggle back on, within 80% of the loop.
    const sputter=Math.min(.35,period*.1);
    const out=Math.min(period*.45,.35+1.1*amount);
    const relight=Math.min(.45,period*.15);
    return (part,phase)=>{
      if(part!==part0)return 1;
      const s=since(phase,start,period);
      if(s<sputter)return stutter(seed,part,9,s,dark);
      if(s<sputter+out)return dark;
      if(s<sputter+out+relight)return stutter(seed,part,10,s,dark);
      return 1;
    };
  }
  case 'sequence':{
    // Light up across the first 55% of the loop, hold, then all go dark.
    const build=.55,hold=.85;
    const ignite=Math.min(.18,period*.05);
    return (part,phase)=>{
      const on=build*rank[part]/Math.max(1,count);
      if(phase<on || phase>=hold)return dark;
      const s=(phase-on)*period;
      return s<ignite?stutter(seed,part,11,s,dark):1;
    };
  }
  }
}
