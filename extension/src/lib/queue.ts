import type { Target } from './send';
import { notSaved } from './words';

/** A send kept while Pinako couldn't be reached. */
export interface Waiting {
  id: string;
  target: Target;
  /** The image the browser downloaded when it was sent, if it could. */
  blob: Blob | null;
  addedAt: number;
  /** Why Pinako refused it on delivery; it then waits until dropped. */
  error?: string;
}

export const MAX_WAITING = 200;
export const MAX_BYTES = 300 * 1024 * 1024;

export function hasRoom(list: readonly Pick<Waiting, 'blob'>[], blobSize: number): boolean {
  if (list.length >= MAX_WAITING) return false;
  const used = list.reduce((sum, w) => sum + (w.blob?.size ?? 0), 0);
  return used + blobSize <= MAX_BYTES;
}

/** "2 items saved", "1 saved, 1 already in your library". */
export function deliverySummary(saved: number, already: number, refused: number): string {
  const parts: string[] = [];
  if (saved) parts.push(already || refused ? `${saved} saved` : `${saved} item${saved === 1 ? '' : 's'} saved`);
  return [...parts, ...notSaved(already, refused)].join(', ');
}

/** Waiting sends, oldest first, in the extension's IndexedDB. */
export interface QueueStore {
  /** How many sends wait, without reading them. */
  count(): Promise<number>;
  list(): Promise<Waiting[]>;
  put(w: Waiting): Promise<void>;
  remove(id: string): Promise<void>;
}

const DB = 'pinako';
const STORE = 'waiting';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      }),
  );
}

export const idbQueue: QueueStore = {
  count: () => run('readonly', (s) => s.count()),
  list: () => run('readonly', (s) => s.getAll() as IDBRequest<Waiting[]>).then((l) => l.sort((a, b) => a.addedAt - b.addedAt)),
  put: (w) => run('readwrite', (s) => s.put(w)).then(() => undefined),
  remove: (id) => run('readwrite', (s) => s.delete(id)).then(() => undefined),
};

export function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
