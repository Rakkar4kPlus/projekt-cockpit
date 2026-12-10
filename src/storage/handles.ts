/**
 * Merkt den Ordner-Handle in IndexedDB, damit nach einem Browser-Neustart nur noch
 * bestätigt werden muss (requestPermission braucht eine Nutzeraktion).
 * Es werden KEINE Fachdaten in IndexedDB gespeichert – nur der Handle.
 */
const DB = 'projekt-cockpit';
const STORE = 'handles';
const KEY = 'datenordner';

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise<T>((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    t.oncomplete = () => d.close();
  });
}

export async function gespeicherterOrdner(): Promise<FileSystemDirectoryHandle | undefined> {
  try {
    return (await tx('readonly', (s) => s.get(KEY))) as FileSystemDirectoryHandle | undefined;
  } catch {
    return undefined;
  }
}

export async function ordnerMerken(h: FileSystemDirectoryHandle): Promise<void> {
  await tx('readwrite', (s) => s.put(h, KEY));
}

export async function ordnerVergessen(): Promise<void> {
  await tx('readwrite', (s) => s.delete(KEY));
}

export type Berechtigung = 'granted' | 'prompt' | 'denied';

export async function berechtigung(h: FileSystemDirectoryHandle, anfragen: boolean): Promise<Berechtigung> {
  const opts = { mode: 'readwrite' as const };
  let p = await h.queryPermission(opts);
  if (p !== 'granted' && anfragen) p = await h.requestPermission(opts);
  return p;
}

/** Chrome/Edge Desktop mit File System Access API in sicherem Kontext. */
export function browserUnterstuetzt(): { ok: boolean; grund?: string } {
  if (typeof window === 'undefined') return { ok: false, grund: 'Kein Browser' };
  if (!window.isSecureContext) return { ok: false, grund: 'Die Seite muss über HTTPS geöffnet werden.' };
  if (!('showDirectoryPicker' in window))
    return {
      ok: false,
      grund:
        'Dieser Browser unterstützt keinen Zugriff auf lokale Ordner (File System Access API). ' +
        'Bitte Google Chrome oder Microsoft Edge (Desktop) verwenden.',
    };
  return { ok: true };
}
