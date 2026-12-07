import {offsetGeometry,selectionId,type Point,type Tube} from './model';

export type ScreenBounds={left:number,top:number,right:number,bottom:number};
export function extendBounds(boxes:Map<string,ScreenBounds>,id:string,b:ScreenBounds){
  const box=boxes.get(id);
  if(!box){boxes.set(id,{left:b.left,top:b.top,right:b.right,bottom:b.bottom});return}
  box.left=Math.min(box.left,b.left);box.top=Math.min(box.top,b.top);
  box.right=Math.max(box.right,b.right);box.bottom=Math.max(box.bottom,b.bottom);
}
type Hooks={
  enabled:()=>boolean, tubes:()=>Tube[], selection:()=>Set<string>, select:(ids:Set<string>)=>void,
  hit:(e:PointerEvent)=>string|undefined, point:(e:PointerEvent,depth:number)=>Point|null,
  bounds:()=>Map<string,ScreenBounds>, marquee:HTMLElement, moved:()=>void, commit:()=>void
};

export function bindMultiSelect(surface:HTMLElement|SVGSVGElement,h:Hooks){
  type Gesture={
    pointer:number,id?:string,x:number,y:number,shift:boolean,dragged:boolean,before:Set<string>,
    depth:number,start:Point|null,boxes?:Map<string,ScreenBounds>,
    members:{tube:Tube,geometry:Pick<Tube,'points'|'holes'>}[]
  };
  let gesture:Gesture|undefined;
  function cancel(){
    if(!gesture)return;
    if(gesture.members.length){
      for(const {tube,geometry} of gesture.members)Object.assign(tube,geometry);
      h.select(gesture.before);h.moved();
    }
    h.marquee.hidden=true;gesture=undefined;
  }
  function handle(e:PointerEvent){
    if(e.type==='pointerdown'){
      if(!h.enabled() || !e.isPrimary || e.button!==0)return;
      const before=h.selection(),id=h.hit(e);
      // Ordinary object and contour-handle gestures belong to the view's own editor.
      if(id && !e.shiftKey && !(before.size>1 && before.has(id)))return;
      const depth=h.tubes().find(t=>selectionId(t)===id)?.depth??0;
      gesture={pointer:e.pointerId,id,x:e.clientX,y:e.clientY,shift:e.shiftKey,dragged:false,before,
        depth,start:id?h.point(e,depth):null,members:[]};
      surface.setPointerCapture(e.pointerId);
    }
    const g=gesture;
    if(!g || e.pointerId!==g.pointer)return;
    e.stopImmediatePropagation();
    if(e.type==='pointercancel' || e.type==='lostpointercapture'){cancel();return}
    const left=Math.min(g.x,e.clientX),right=Math.max(g.x,e.clientX);
    const top=Math.min(g.y,e.clientY),bottom=Math.max(g.y,e.clientY);
    if(!g.dragged && Math.hypot(right-left,bottom-top)>=4){
      g.dragged=true;
      if(!g.id)g.boxes=h.bounds();
      else if(g.start){
        const ids=new Set(g.before).add(g.id);
        g.members=h.tubes().filter(t=>ids.has(selectionId(t))).map(tube=>({tube,geometry:{points:tube.points,holes:tube.holes}}));
        if(!g.before.has(g.id))h.select(ids);
      }
    }
    if(g.dragged && !g.id){
      Object.assign(h.marquee.style,{left:left+'px',top:top+'px',width:(right-left)+'px',height:(bottom-top)+'px'});
      h.marquee.hidden=false;
    }else if(g.dragged && g.start && g.members.length){
      const p=h.point(e,g.depth);
      if(p){
        for(const {tube,geometry} of g.members)Object.assign(tube,offsetGeometry(geometry,p[0]-g.start[0],p[1]-g.start[1]));
        h.moved();
      }
    }
    if(e.type!=='pointerup')return;
    if(g.dragged && g.id)h.commit();
    else{
      const ids=g.shift?new Set(g.before):new Set<string>();
      if(g.boxes){
        for(const [id,b] of g.boxes)if(b.left>=left && b.top>=top && b.right<=right && b.bottom<=bottom)ids.add(id);
      }else if(g.id && !ids.delete(g.id))ids.add(g.id);
      h.select(ids);
    }
    h.marquee.hidden=true;gesture=undefined;
  }
  for(const event of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture']){
    surface.addEventListener(event,handle as EventListener,{capture:true});
  }
  window.addEventListener('keydown',e=>{if(e.key==='Escape' && gesture)cancel()});
  return cancel;
}
