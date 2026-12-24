import type { Destination, QueuedFile } from './store';

/*
 * On touch devices the queue is also kept in the browser's storage. Android
 * may end Chrome while the phone is locked or another app is open, and the
 * page's memory goes with it: the files that weren't uploaded yet come back
 * as failed, with Retry, the next time Pinako opens.
 */

/** What a kept file needs to be tried again. */
export interface KeptRow {
  id: string;
  user: string;
  /** The page that has it in its queue. */
  page: string;
  addedAt: number;
  folderId: number | null;
  commonTags: string[];
  entry: Pick<
    QueuedFile,
    'url' | 'name' | 'fileName' | 'size' | 'width' | 'height' | 'preview' | 'tags' | 'sources' | 'site' | 'description' | 'token' | 'error'
  >;
}

/** Kept files that nobody came back for go after this long. */
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;

export const CLOSED = 'Not uploaded: Pinako was closed.';

/** Whether there is still something to do for an entry, and a way to do it. A share waits in its own place until it is saved. */
export const isUnfinished = (it: QueuedFile) =>
  !isHeld(it) &&
  it.status !== 'done' && it.status !== 'duplicate' && !it.groupId && !(it.status === 'failed' && it.error?.startsWith('Not an image'));

export function keptEntry(it: QueuedFile): KeptRow['entry'] {
  const { url, name, fileName, size, width, height, tags, sources, site, description, token } = it;
  return {
    url,
    name,
    fileName,
    size,
    width,
    height,
    // A file's own preview is an address that ends with the page.
    preview: it.preview?.startsWith('data:') ? it.preview : undefined,
    tags,
    sources,
    site,
    description,
    token,
    error: it.status === 'failed' ? it.error : undefined,
  };
}

export function restoredEntry(row: Pick<KeptRow, 'id' | 'entry'>, file?: File): QueuedFile {
  const gone = !file && !row.entry.url;
  return { ...row.entry, id: row.id, file, status: 'failed', error: gone ? `${CLOSED} Choose the file again.` : (row.entry.error ?? CLOSED), progress: 0, similar: [] };
}

/** Whether an entry only shows on the share screen so far: nobody has pressed Save. */
export const isHeld = (it: QueuedFile) => it.share !== undefined && !it.into;

const DB = 'pinako.uploads';
const ROWS = 'rows';
/** Apart from the rows, so that a changed tag doesn't write the image again. */
const FILES = 'files';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(ROWS, { keyPath: 'id' });
      req.result.createObjectStore(FILES);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let db: Promise<IDBDatabase> | null = null;

/** Runs `fn` in one transaction; resolves once it is stored. */
async function change<T>(fn: (rows: IDBObjectStore, files: IDBObjectStore) => T): Promise<T> {
  db ??= open();
  const tx = (await db).transaction([ROWS, FILES], 'readwrite');
  return new Promise((resolve, reject) => {
    const result = fn(tx.objectStore(ROWS), tx.objectStore(FILES));
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error);
  });
}

const page = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const lockOf = (p: string) => `pinako.uploads.${p}`;
let owned: Promise<void> | null = null;

/**
 * Shows other tabs that this page is alive, so they leave its files alone.
 * Without HTTPS there are no locks, and a second tab takes them for lost.
 */
function own(): Promise<void> {
  owned ??= new Promise((resolve) => {
    if (!navigator.locks) return resolve();
    navigator.locks
      .request(lockOf(page), () => {
        resolve();
        return new Promise(() => {});
      })
      .catch(() => resolve());
  });
  return owned;
}

/** What was last written, by id. */
const written = new Map<string, { it: QueuedFile; folderId: number | null; commonTags: string[]; user: string; addedAt: number }>();

/** Brings what is kept in line with the queue. Storage that is full or off only means that nothing is kept. */
export function keep(queue: QueuedFile[], options: Destination, user: string | undefined) {
  const left = new Set(written.keys());
  const rows: KeptRow[] = [];
  const files = new Map<string, File>();
  for (const it of queue) {
    if (!isUnfinished(it)) continue;
    left.delete(it.id);
    const { folderId, commonTags } = it.into ?? options;
    const before = written.get(it.id);
    if (before && before.it === it && before.folderId === folderId && before.commonTags === commonTags) continue;
    // Someone else may have signed in since: a file stays with who added it.
    const owner = before?.user ?? user;
    if (!owner) continue;
    const addedAt = before?.addedAt ?? Date.now() + written.size / 1000;
    const entry = keptEntry(it);
    const same = before && before.folderId === folderId && before.commonTags === commonTags && JSON.stringify(keptEntry(before.it)) === JSON.stringify(entry);
    written.set(it.id, { it, folderId, commonTags, user: owner, addedAt });
    if (same) continue;
    rows.push({ id: it.id, user: owner, page, addedAt, folderId, commonTags, entry });
    if (!before && it.file) files.set(it.id, it.file);
  }
  for (const id of left) written.delete(id);
  if (!rows.length && !left.size) return;
  void own().then(() => {
    // Each on its own: one that doesn't fit leaves the others kept.
    for (const row of rows) {
      const file = files.get(row.id);
      change((r, f) => {
        r.put(row);
        if (file) f.put(file, row.id);
      }).catch(() => {});
    }
    if (left.size) {
      change((r, f) => {
        for (const id of left) {
          r.delete(id);
          f.delete(id);
        }
      }).catch(() => {});
    }
  });
}

/** Takes over the user's files from pages that are gone, oldest first. */
export async function takeLost(user: string): Promise<{ entries: QueuedFile[]; folderId: number | null; commonTags: string[] } | null> {
  const take = async () => {
    await own();
    const locks = (await navigator.locks?.query())?.held?.map((l) => l.name) ?? [];
    const found: { row: KeptRow; file?: File }[] = [];
    await change((rows, files) => {
      const all = rows.getAll() as IDBRequest<KeptRow[]>;
      all.onsuccess = () => {
        for (const row of all.result) {
          if (row.page === page || locks.includes(lockOf(row.page))) continue;
          if (Date.now() - row.addedAt > MAX_AGE) {
            rows.delete(row.id);
            files.delete(row.id);
          } else if (row.user === user) {
            const kept = { row, file: undefined as File | undefined };
            found.push(kept);
            rows.put({ ...row, page });
            const req = files.get(row.id) as IDBRequest<File | undefined>;
            req.onsuccess = () => {
              kept.file = req.result;
            };
          }
        }
      };
    });
    found.sort((a, b) => a.row.addedAt - b.row.addedAt);
    const entries = found.map(({ row, file }) => restoredEntry(row, file));
    const last = found.at(-1)?.row;
    if (!last) return null;
    found.forEach(({ row }, i) => written.set(row.id, { it: entries[i]!, folderId: row.folderId, commonTags: row.commonTags, user, addedAt: row.addedAt }));
    return { entries, folderId: last.folderId, commonTags: last.commonTags };
  };
  try {
    // One tab at a time, or two that open together would both take them.
    return navigator.locks ? await navigator.locks.request(lockOf('take'), take) : await take();
  } catch {
    return null;
  }
}
