import {offsetGeometry,selectionId,type Point,type Tube} from './model';

type Hooks={
  mode:()=>string, enter:()=>void, tubes:()=>Tube[], ids:Set<string>,
  hit:(e:PointerEvent)=>string|undefined, point:(e:PointerEvent,depth:number)=>Point|null,
  selectionChanged:()=>void, moved:()=>void, commit:()=>void
};

// A tap toggles membership on release. Crossing the drag threshold grabs the
// entire selection, including the object under the finger if it was unselected.
export function bindMultiSelect(surface:HTMLElement|SVGSVGElement,h:Hooks){
  let gesture:{pointer:number,id?:string,x:number,y:number,depth:number,start:Point,
    before:string[],dragging:boolean,members:{tube:Tube,geometry:Pick<Tube,'points'|'holes'>}[]} | undefined;
  function cancel(){
    if(gesture?.dragging){
      for(const {tube,geometry} of gesture.members)Object.assign(tube,geometry);
      h.ids.clear();for(const id of gesture.before)h.ids.add(id);
      h.selectionChanged();h.moved();
    }
    gesture=undefined;
  }
  function handle(e:PointerEvent){
    if(e.type==='pointerdown'){
      if(!e.isPrimary || e.button!==0)return;
      if(h.mode()!=='multi'){
        if(h.mode()!=='select' || !e.shiftKey)return;
        h.enter();
      }
      const id=h.hit(e),depth=h.tubes().find(t=>selectionId(t)===id)?.depth??0;
      const start=h.point(e,depth);
      if(!start)return;
      gesture={pointer:e.pointerId,id,x:e.clientX,y:e.clientY,depth,start,before:[...h.ids],dragging:false,members:[]};
      surface.setPointerCapture(e.pointerId);
    }
    if(!gesture || e.pointerId!==gesture.pointer)return;
    e.stopImmediatePropagation();
    const g=gesture;
    if(e.type==='pointermove' && g.id){
      if(!g.dragging){
        if(Math.hypot(e.clientX-g.x,e.clientY-g.y)<4)return;
        g.dragging=true;
        h.ids.add(g.id);
        g.members=h.tubes().filter(t=>h.ids.has(selectionId(t))).map(tube=>({tube,geometry:{points:tube.points,holes:tube.holes}}));
        h.selectionChanged();
      }
      const p=h.point(e,g.depth);
      if(p){
        for(const {tube,geometry} of g.members)Object.assign(tube,offsetGeometry(geometry,p[0]-g.start[0],p[1]-g.start[1]));
        h.moved();
      }
    }else if(e.type==='pointerup'){
      if(g.dragging)h.commit();
      else{
        if(!g.id)h.ids.clear();
        else if(!h.ids.delete(g.id))h.ids.add(g.id);
        h.selectionChanged();
      }
      gesture=undefined;
    }else if(e.type==='pointercancel' || e.type==='lostpointercapture')cancel();
  }
  for(const event of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture']){
    surface.addEventListener(event,handle as EventListener,{capture:true});
  }
  return cancel;
}
