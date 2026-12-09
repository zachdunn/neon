import type {Project,Tube} from '@neon-signs/sign';

export type DraftState={
  project:Project;
  brush:Pick<Tube,'color'|'radius'|'emission'|'depth'> & {smoothing:number};
  powered:boolean;
  settings:string[];
};
export type Draft={id:string;slug:string;updated:number;state:DraftState};

let connection:Promise<IDBDatabase>|undefined;
function database(){
  if(!connection){
    connection=new Promise<IDBDatabase>((resolve,reject)=>{
      const request=indexedDB.open('neon-editor-drafts',1);
      request.onupgradeneeded=()=>{
        request.result.createObjectStore('drafts',{keyPath:'id'}).createIndex('updated','updated');
      };
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
  }
  return connection;
}

export async function saveDraft(draft:Draft){
  const db=await database();
  return new Promise<void>((resolve,reject)=>{
    const tx=db.transaction('drafts','readwrite');
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error);
    tx.objectStore('drafts').put(draft);
    tx.commit();
  });
}

export async function readDraft(id?:string){
  const db=await database();
  return new Promise<Draft|undefined>((resolve,reject)=>{
    const store=db.transaction('drafts').objectStore('drafts');
    if(id){
      const request=store.get(id);
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    }else{
      const request=store.index('updated').openCursor(null,'prev');
      request.onsuccess=()=>resolve(request.result?.value);
      request.onerror=()=>reject(request.error);
    }
  });
}

export async function listDrafts(){
  const db=await database();
  return new Promise<Draft[]>((resolve,reject)=>{
    const request=db.transaction('drafts').objectStore('drafts').index('updated').getAll();
    request.onsuccess=()=>resolve(request.result.reverse());
    request.onerror=()=>reject(request.error);
  });
}

export async function deleteDraft(id:string){
  const db=await database();
  return new Promise<void>((resolve,reject)=>{
    const tx=db.transaction('drafts','readwrite');
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error);
    tx.objectStore('drafts').delete(id);
    tx.commit();
  });
}
