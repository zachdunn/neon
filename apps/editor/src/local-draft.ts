import type { Project, Tube } from '@neon-signs/sign';

export type DraftState = {
  project: Project;
  brush: Pick<Tube, 'color' | 'radius' | 'emission' | 'depth'> & { smoothing: number };
  powered: boolean;
  settings: string[];
};
export type Draft = { id: string; slug: string; updated: number; state: DraftState };

let connection: Promise<IDBDatabase> | undefined;
function database() {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('neon-editor-drafts', 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('drafts'))
          db.createObjectStore('drafts', { keyPath: 'id' }).createIndex('updated', 'updated');
        // Gallery clips rendered from each draft, kept apart so listing drafts stays light.
        if (!db.objectStoreNames.contains('previews'))
          db.createObjectStore('previews', { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return connection;
}

export async function saveDraft(draft: Draft) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('drafts', 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.objectStore('drafts').put(draft);
    tx.commit();
  });
}

export async function readDraft(id?: string) {
  const db = await database();
  return new Promise<Draft | undefined>((resolve, reject) => {
    const store = db.transaction('drafts').objectStore('drafts');
    if (id) {
      const request = store.get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    } else {
      const request = store.index('updated').openCursor(null, 'prev');
      request.onsuccess = () => resolve(request.result?.value);
      request.onerror = () => reject(request.error);
    }
  });
}

export async function listDrafts() {
  const db = await database();
  return new Promise<Draft[]>((resolve, reject) => {
    const request = db.transaction('drafts').objectStore('drafts').index('updated').getAll();
    request.onsuccess = () => resolve(request.result.reverse());
    request.onerror = () => reject(request.error);
  });
}

export async function deleteDraft(id: string) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['drafts', 'previews'], 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.objectStore('drafts').delete(id);
    tx.objectStore('previews').delete(id);
    tx.commit();
  });
}

/** A short loop and a still frame rendered from a draft, for the gallery. */
export type Preview = { id: string; rendered: number; poster: Blob; video?: Blob };

export async function savePreview(preview: Preview) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('previews', 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.objectStore('previews').put(preview);
    tx.commit();
  });
}

export async function readPreviews(ids: string[]) {
  const db = await database();
  return new Promise<Map<string, Preview>>((resolve, reject) => {
    const store = db.transaction('previews').objectStore('previews');
    const found = new Map<string, Preview>();
    let left = ids.length;
    if (!left) resolve(found);
    for (const id of ids) {
      const request = store.get(id);
      request.onsuccess = () => {
        if (request.result) found.set(id, request.result);
        if (!--left) resolve(found);
      };
      request.onerror = () => reject(request.error);
    }
  });
}
