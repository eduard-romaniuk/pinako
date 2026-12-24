import type { QueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { post, postWithProgress } from '@/api/client';
import { getSession } from '@/api/session';
import type { Folder, MicroItem, Item } from '@/api/types';
import { invalidateLibrary } from '@/features/items/bulk';
import { readAccountPref, subscribeAccountPrefs, writeAccountPref } from '@/lib/accountPrefs';
import { ART_EXTENSIONS, hasArtExtension } from '@/lib/artFiles';
import { isTouch } from '@/lib/device';
import { isHeld, keep, takeLost } from './keep';
import { guarded, isCutOff, reasonOf } from './request';
import { childNamed, clashFor, dirsOf, freeName, isHidden, type Clash } from './tree';

export type UploadStatus = 'fetching' | 'checking' | 'ready' | 'duplicate' | 'uploading' | 'done' | 'failed';

export interface SimilarMatch {
  item: MicroItem;
  /** 0 to 100. */
  score: number;
}

export interface QueuedFile {
  id: string;
  file?: File;
  url?: string;
  name: string;
  /** The original file name, sent so the item keeps it as its name. */
  fileName?: string;
  size?: number;
  width?: number;
  height?: number;
  /** Object URL of the file, for the preview. */
  preview?: string;
  tags: string[];
  /** Source URLs, e.g. from a page import. */
  sources?: string[];
  /** The site a page import came from, e.g. "danbooru". */
  site?: string;
  /** The artist's commentary or caption from a page import. */
  description?: string;
  status: UploadStatus;
  progress: number;
  /** Temporary upload token, reused for the item. */
  token?: string;
  exact?: MicroItem;
  similar: SimilarMatch[];
  itemId?: number;
  /** An exact duplicate from a dropped folder that was filed into its new folder. */
  filedExisting?: boolean;
  error?: string;
  /** The dropped folder this file came from. */
  groupId?: string;
  /** Subfolders inside the dropped folder ([] for files at its top). */
  dir?: string[];
  /** The share from another app it came with. It isn't uploaded before it has an `into`. */
  share?: string;
  /** Where it goes, when that was chosen on the share screen and not on the Upload page. */
  into?: Destination;
}

/** A dropped folder: its tree is recreated as Pinako folders on upload. */
export interface UploadGroup {
  id: string;
  /** The dropped folder's own name. */
  name: string;
  /** What to do when a folder with this name already exists there. */
  choice: 'merge' | 'new' | null;
  /** The typed name for "new folder"; null: the suggested free name. */
  newName: string | null;
  collapsed: boolean;
  /** The user can't create folders: files go into "Put into" as loose files. */
  flat: boolean;
}

/** A file from a drop or a folder picker, with the folders it sat in. */
export interface DroppedFile {
  file: File;
  /** Folder names from the dropped folder down; [] for a loose file. */
  path: string[];
}

interface SearchResult {
  exactItem: MicroItem | null;
  similarItems: { distance: number; item: MicroItem }[];
}

/** One image the server fetched from a URL (gallery-dl or a direct link). */
export interface ImportedFile {
  token: string;
  name: string;
  size: number;
  width: number | null;
  height: number | null;
  /** A small JPEG preview as a data URL. */
  thumbnail: string | null;
  site: string | null;
  /** Tags with type prefixes, e.g. `artist:name`. */
  tags: string[];
  sources: string[];
  /** The artist's commentary or the post's caption, as plain text. */
  description: string;
}

export interface ImportResult {
  files: ImportedFile[];
  /** Files that weren't images (videos, ...). */
  skipped: number;
}

export interface Destination {
  /** null: the Inbox. */
  folderId: number | null;
  commonTags: string[];
}

export interface UploadOptions extends Destination {
  /** Queue auto-tagging for each new item (remembered). */
  autotag: boolean;
  /** With autotag: also look up on SauceNAO (remembered). */
  saucenao: boolean;
}

/** The auto-tag and SauceNAO ticks, remembered on the account. */
const AUTOTAG_KEY = 'pref.uploadAutotag';
const storedAutotag = (): { autotag: boolean; saucenao: boolean } => {
  const v = readAccountPref(AUTOTAG_KEY) as { autotag?: unknown; saucenao?: unknown } | undefined;
  return { autotag: v?.autotag === true, saucenao: v?.saucenao !== false };
};

interface State {
  queue: QueuedFile[];
  groups: UploadGroup[];
  options: UploadOptions;
  running: boolean;
}

const storedFolder = (): number | null => {
  const v = readAccountPref('pref.uploadFolder');
  return typeof v === 'number' ? v : null;
};

let state: State = { queue: [], groups: [], options: { folderId: storedFolder(), commonTags: [], ...storedAutotag() }, running: false };
// The account's choices arrive after sign-in; take them while nothing is queued.
subscribeAccountPrefs(() => {
  if (state.queue.length || state.running) return;
  const folderId = storedFolder();
  const ticks = storedAutotag();
  const o = state.options;
  if (o.folderId !== folderId || o.autotag !== ticks.autotag || o.saucenao !== ticks.saucenao) set({ options: { ...o, folderId, ...ticks } });
});
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => {
  state = { ...state, ...next };
  if (isTouch()) keep(state.queue, state.options, getSession()?.user);
  listeners.forEach((l) => l());
};
const patch = (id: string, changes: Partial<QueuedFile>) =>
  set({ queue: state.queue.map((it) => (it.id === id ? { ...it, ...changes } : it)) });
const find = (id: string) => state.queue.find((it) => it.id === id);
/** Replace the queue, dropping groups that have no files left. */
const setQueue = (queue: QueuedFile[]) => set({ queue, groups: state.groups.filter((g) => queue.some((it) => it.groupId === g.id)) });

/** Where a dropped folder lands and whether it still needs an answer. */
export interface GroupPlan {
  clash: Clash | null;
  /** The answer in effect: a smart-folder clash can only be "new". */
  choice: 'merge' | 'new' | null;
  /** The name of the top folder that will hold the files. */
  rootName: string;
  /** The suggested free name for "new folder". */
  suggested: string;
  /** A clash without an answer (or an empty new name): upload waits. */
  blocked: boolean;
}

export function planGroup(group: UploadGroup, folders: Folder[], parent: number | null): GroupPlan {
  const clash = group.flat ? null : clashFor(folders, parent, group.name);
  const suggested = clash ? freeName(folders, parent, group.name) : group.name;
  const choice = !clash ? null : clash.canMerge ? group.choice : 'new';
  const newName = (group.newName ?? suggested).trim();
  const rootName = choice === 'merge' ? clash!.folder.name : choice === 'new' ? newName : group.name;
  const blocked = !!clash && (choice === null || (choice === 'new' && !newName));
  return { clash, choice, rootName, suggested, blocked };
}

/** The dropped folders that still need an answer before uploading. */
export const blockedGroups = (groups: UploadGroup[], folders: Folder[], parent: number | null) =>
  groups.filter((g) => planGroup(g, folders, parent).blocked);

/**
 * Finds or creates the Pinako folder for each dropped subfolder, once per
 * upload run. Promises are shared so the two upload workers don't race.
 */
export function folderResolver(
  folders: Folder[],
  parent: number | null,
  create: (name: string, parent: number | null) => Promise<number>,
) {
  const cache = new Map<string, Promise<number>>();
  const resolve = (group: UploadGroup, dir: string[]): Promise<number> => {
    const key = `${group.id}/${dir.join('/')}`;
    let found = cache.get(key);
    if (!found) {
      found = (async () => {
        if (!dir.length) {
          const plan = planGroup(group, folders, parent);
          if (plan.choice === 'merge') return plan.clash!.folder.id;
          return create(plan.rootName, parent);
        }
        const above = await resolve(group, dir.slice(0, -1));
        const name = dir[dir.length - 1]!;
        // Inside a merged folder, subfolders with the same name merge too.
        const existing = childNamed(folders, above, name);
        return existing?.kind === 'folder' ? existing.id : create(name, above);
      })();
      cache.set(key, found);
      // A failed create can be retried by the next file.
      found.catch(() => cache.delete(key));
    }
    return found;
  };
  return resolve;
}

export function useUploads() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

let seq = 0;
const newId = () => `u${Date.now().toString(36)}${(seq++).toString(36)}`;

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/bmp', 'image/heif', 'image/heic'];

/**
 * What each touch picker asks for. Android shows its gallery only when nothing
 * but images is asked for, and leaves out the camera only when no image type
 * is named; what isn't an image is refused after picking.
 */
export const TOUCH_ACCEPT = { gallery: IMAGE_TYPES.join(','), camera: 'image/*', files: 'application/octet-stream' };

/** For the file picker's `accept`. */
export const ACCEPT = [...IMAGE_TYPES, ...ART_EXTENSIONS];

/** Whether the upload takes the file: an image type, or a drawing program's file (browsers rarely know their types). */
export const isAccepted = (file: File) => IMAGE_TYPES.includes(file.type) || hasArtExtension(file.name);

function readSize(url: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

// Checking (upload to temporary storage + reverse search) runs two at a time.
let checking = 0;
function pump() {
  while (checking < 2) {
    const next = state.queue.find((it) => it.status === 'checking' && it.file && !it.token && it.progress === 0);
    if (!next) return;
    checking++;
    patch(next.id, { progress: 0.001 });
    check(next.id).finally(() => {
      checking--;
      pump();
    });
  }
}

async function check(id: string) {
  const it = find(id);
  if (!it?.file) return;
  try {
    const { token } = await guarded((signal, alive) =>
      postWithProgress<{ token: string }>(
        '/uploads',
        { content: it.file! },
        undefined,
        (f) => {
          alive();
          patch(id, { progress: Math.max(0.001, f) });
        },
        signal,
      ),
    );
    if (!find(id)) return;
    patch(id, { token });
    await reverseSearch(id, token);
  } catch (e) {
    if (find(id)) patch(id, { status: 'failed', error: reasonOf(e), progress: 0 });
  }
}

/** Look for the same or a similar image in the library. */
async function reverseSearch(id: string, token: string) {
  const res = await guarded((signal) => post<SearchResult>('/items/reverse-search', { body: { contentToken: token }, signal }));
  if (!find(id)) return;
  patch(id, {
    status: res.exactItem ? 'duplicate' : 'ready',
    exact: res.exactItem ?? undefined,
    similar: res.similarItems
      .map((s) => ({ item: s.item, score: Math.round((1 - s.distance) * 100) }))
      .filter((s) => s.score >= 80)
      .slice(0, 3),
    progress: 0,
  });
}

/** Check a file the server already has; it forgets them after a while, and then the file is sent (or fetched) again. */
async function checkAgain(id: string, token: string) {
  patch(id, { status: 'checking', error: undefined, progress: 0.001 });
  try {
    await reverseSearch(id, token);
  } catch (e) {
    if (!find(id)) return;
    patch(id, { status: 'failed', error: reasonOf(e), token: isCutOff(e) ? token : undefined, progress: 0 });
    if (!isCutOff(e)) uploads.retry(id);
  }
}

/** The http(s) links in a piece of text (one per line or space-separated). */
export function linksIn(text: string): string[] {
  const found = text.match(/https?:\/\/[^\s<>"'「」『』【】（）、。，]+/gi) ?? [];
  return [...new Set(found.map(withoutSentence))];
}

/** Takes off what belongs to the sentence around a link: a full stop, or a bracket opened before it. */
function withoutSentence(link: string): string {
  for (;;) {
    const last = link.at(-1)!;
    const open = { ')': '(', ']': '[' }[last];
    const stray = open ? link.split(last).length > link.split(open).length : '.,;:!?…'.includes(last);
    if (!stray) return link;
    link = link.slice(0, -1);
  }
}

/** A short label for a URL: host and path, without the scheme. */
export const urlLabel = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');

/** Fetching a post with many images takes the server a while, and it says nothing meanwhile. */
const FETCH_SILENCE = 180_000;

/** Ask the server to fetch a URL; the placeholder row becomes one row per image. */
async function fetchUrl(id: string, url: string) {
  try {
    const res = await guarded((signal) => post<ImportResult>('/uploads/from-url', { body: { url }, signal }), FETCH_SILENCE);
    if (!find(id)) return;
    if (!res.files.length) throw new Error('Nothing to import at this URL.');
    const { share, into } = find(id)!;
    const rows: QueuedFile[] = res.files.map((f, i) => ({
      share,
      into,
      id: i === 0 ? id : newId(),
      url,
      token: f.token,
      name: res.files.length > 1 ? `${urlLabel(url)} (${i + 1} of ${res.files.length})` : urlLabel(url),
      fileName: f.name || undefined,
      size: f.size,
      width: f.width ?? undefined,
      height: f.height ?? undefined,
      preview: f.thumbnail ?? undefined,
      tags: f.tags,
      sources: f.sources,
      description: f.description || undefined,
      site: f.site && f.site !== 'directlink' ? f.site : undefined,
      status: 'checking',
      progress: 0,
      similar: [],
      error: undefined,
    }));
    const at = state.queue.findIndex((x) => x.id === id);
    const queue = [...state.queue];
    queue.splice(at, 1, ...rows);
    set({ queue });
    await Promise.all(
      rows.map((r) =>
        reverseSearch(r.id, r.token!).catch((e) => {
          if (find(r.id)) patch(r.id, { status: 'failed', error: reasonOf(e), progress: 0 });
        }),
      ),
    );
  } catch (e) {
    if (find(id)) patch(id, { status: 'failed', error: reasonOf(e), progress: 0 });
  }
}

export const uploads = {
  addFiles(files: Iterable<File>) {
    return uploads.addDropped([...files].map((file) => ({ file, path: [] })), false);
  },

  /** Queue what another app shared: images, with the link they came with as their source, or else the links' images. */
  addShare(share: string, files: File[], links: string[]) {
    if (files.length) uploads.addDropped(files.map((file) => ({ file, path: [] })), false, { share, sources: links.length ? links : undefined });
    else links.forEach((l) => uploads.addUrl(l, share));
  },

  /** Take a share that wasn't saved off the queue again. */
  dropShare(share: string) {
    const held = state.queue.filter((it) => it.share === share && isHeld(it));
    for (const it of held) if (it.preview) URL.revokeObjectURL(it.preview);
    if (held.length) setQueue(state.queue.filter((it) => !held.includes(it)));
  },

  /** Upload what is ready of a share. */
  saveShare(share: string, into: Destination, qc: QueryClient, folders: Folder[]) {
    set({ queue: state.queue.map((it) => (it.share === share && it.status !== 'done' && it.status !== 'uploading' ? { ...it, into } : it)) });
    return uploads.uploadAll(qc, folders);
  },

  /**
   * Queue dropped or picked files. Files from a folder form a group per
   * top folder; with `keepTree` false (no right to create folders) they
   * are uploaded as loose files.
   */
  addDropped(files: DroppedFile[], keepTree: boolean, extra: Pick<QueuedFile, 'share' | 'sources'> = {}) {
    const added: QueuedFile[] = [];
    const groups: UploadGroup[] = [];
    for (const { file, path } of files) {
      let groupId: string | undefined;
      const top = path[0];
      if (top !== undefined) {
        let group = groups.find((g) => g.name === top);
        if (!group) {
          group = { id: newId(), name: top, choice: null, newName: null, collapsed: false, flat: !keepTree };
          groups.push(group);
        }
        groupId = group.id;
      }
      const ok = isAccepted(file);
      const preview = ok && !hasArtExtension(file.name) ? URL.createObjectURL(file) : undefined;
      const entry: QueuedFile = {
        id: newId(),
        file,
        name: file.name || 'Pasted image',
        fileName: file.name || undefined,
        size: file.size,
        preview,
        tags: [],
        status: ok ? 'checking' : 'failed',
        error: ok ? undefined : 'Not an image Pinako can store (PNG, JPEG, GIF, WebP, AVIF).',
        progress: 0,
        similar: [],
        ...(groupId ? { groupId, dir: path.slice(1) } : {}),
        ...extra,
      };
      added.push(entry);
      if (preview) readSize(preview).then((size) => size && find(entry.id) && patch(entry.id, size));
    }
    set({ queue: [...state.queue, ...added], groups: [...state.groups, ...groups] });
    pump();
    return added.length;
  },

  /** Add an image link or a post page (Danbooru, Gelbooru, ...); the server fetches it. */
  addUrl(url: string, share?: string) {
    const id = newId();
    set({ queue: [...state.queue, { id, url, name: urlLabel(url), tags: [], status: 'fetching', progress: 0, similar: [], share }] });
    void fetchUrl(id, url);
  },

  remove(id: string) {
    const it = find(id);
    if (it?.preview) URL.revokeObjectURL(it.preview);
    setQueue(state.queue.filter((x) => x.id !== id));
  },

  /** Take a whole dropped folder off the queue. */
  removeGroup(groupId: string) {
    for (const it of state.queue) if (it.groupId === groupId && it.status !== 'uploading' && it.preview) URL.revokeObjectURL(it.preview);
    setQueue(state.queue.filter((x) => x.groupId !== groupId || x.status === 'uploading'));
  },

  clearFinished() {
    for (const it of state.queue) if (it.status === 'done' && it.preview) URL.revokeObjectURL(it.preview);
    setQueue(state.queue.filter((x) => x.status !== 'done'));
  },

  setGroup(groupId: string, changes: Partial<Pick<UploadGroup, 'choice' | 'newName' | 'collapsed'>>) {
    set({ groups: state.groups.map((g) => (g.id === groupId ? { ...g, ...changes } : g)) });
  },

  setTags(id: string, tags: string[]) {
    patch(id, { tags });
  },

  setDescription(id: string, description: string) {
    patch(id, { description });
  },

  setOptions(options: Partial<UploadOptions>) {
    set({ options: { ...state.options, ...options } });
    if ('autotag' in options || 'saucenao' in options) {
      writeAccountPref(AUTOTAG_KEY, { autotag: state.options.autotag, saucenao: state.options.saucenao });
    }
  },

  /** Create items for every ready file, two at a time. Exact duplicates are skipped. */
  async uploadAll(qc: QueryClient, folders: Folder[]) {
    if (state.running) return;
    const { options } = state;
    const { folderId, autotag, saucenao } = options;
    if (blockedGroups(state.groups, folders, folderId).length) return;
    set({ running: true });
    const resolveFolder = folderResolver(folders, folderId, (name, parent) =>
      post<Folder>('/folders', { body: { name, ...(parent !== null ? { parent } : {}) } }).then((f) => f.id),
    );
    const groupOf = (it: QueuedFile) => (it.groupId ? state.groups.find((g) => g.id === it.groupId && !g.flat) : undefined);
    const work = async () => {
      for (;;) {
        const it = state.queue.find((x) => (x.status === 'ready' && !isHeld(x)) || (x.status === 'duplicate' && !!groupOf(x)));
        if (!it) return;
        const group = groupOf(it);
        if (it.status === 'duplicate') {
          // Already in the library: file the existing item into its new folder.
          patch(it.id, { status: 'uploading', progress: 0 });
          try {
            const target = await resolveFolder(group!, it.dir ?? []);
            await guarded((signal) => post(`/folder/${target}/items`, { body: { items: [it.exact!.id] }, signal }));
            patch(it.id, { status: 'done', itemId: it.exact!.id, filedExisting: true, progress: 1 });
          } catch (e) {
            patch(it.id, { status: 'failed', error: reasonOf(e), progress: 0 });
          }
          continue;
        }
        patch(it.id, { status: 'uploading', progress: 0 });
        try {
          const own = it.into ?? options;
          const target = group ? await resolveFolder(group, it.dir ?? []) : own.folderId;
          const tags = [...new Set([...own.commonTags, ...it.tags])];
          const body: Record<string, unknown> = {
            tags,
            ...(it.fileName ? { name: it.fileName } : {}),
            ...(it.sources?.length ? { sources: it.sources } : {}),
            ...(it.description !== undefined ? { description: it.description } : {}),
            ...(target !== null ? { folders: [target] } : {}),
            ...(autotag ? { autotag: true, saucenao } : {}),
          };
          let created: Item;
          if (it.token) {
            created = await guarded((signal) => post<Item>('/items/', { body: { ...body, contentToken: it.token }, signal }));
          } else if (it.file) {
            created = await guarded((signal, alive) =>
              postWithProgress<Item>(
                '/items/',
                { content: it.file! },
                body,
                (f) => {
                  alive();
                  patch(it.id, { progress: f });
                },
                signal,
              ),
            );
          } else {
            throw new Error('The fetched file expired. Retry to fetch it again.');
          }
          patch(it.id, { status: 'done', itemId: created.id, progress: 1 });
        } catch (e) {
          // Tokens expire; a failed file can be retried with its file.
          patch(it.id, { status: 'failed', error: reasonOf(e), token: isCutOff(e) ? it.token : undefined, progress: 0 });
        }
      }
    };
    try {
      await Promise.all([work(), work()]);
    } finally {
      set({ running: false });
      invalidateLibrary(qc);
    }
  },

  retryAll() {
    for (const it of state.queue) if (canRetry(it)) uploads.retry(it.id);
  },

  /** Bring back the files that were not uploaded when Pinako was last closed. Returns how many. */
  async restore(user: string): Promise<number> {
    if (!isTouch()) return 0;
    const lost = await takeLost(user);
    if (!lost) return 0;
    const entries = lost.entries.map((it) =>
      it.file && !it.preview && !hasArtExtension(it.file.name) ? { ...it, preview: URL.createObjectURL(it.file) } : it,
    );
    const { folderId, commonTags } = lost;
    set({ queue: [...entries, ...state.queue], ...(state.queue.length ? {} : { options: { ...state.options, folderId, commonTags } }) });
    return entries.length;
  },

  retry(id: string) {
    const it = find(id);
    if (!it) return;
    if (it.token) {
      void checkAgain(id, it.token);
    } else if (it.file && isAccepted(it.file)) {
      patch(id, { status: 'checking', error: undefined, token: undefined, progress: 0 });
      pump();
    } else if (it.url) {
      // Tokens expire after a while: fetch the URL again (tags start over).
      patch(id, { status: 'fetching', error: undefined, token: undefined, tags: [], description: undefined, progress: 0 });
      void fetchUrl(id, it.url);
    }
  },
};

/** Whether Retry can do something about an entry. */
export const canRetry = (it: QueuedFile) => it.status === 'failed' && !!(it.file || it.url) && !it.error?.startsWith('Not an image');

/** Files from a drop, with the folders they sat in for dropped folders. */
export async function filesFromDrop(dt: DataTransfer): Promise<DroppedFile[]> {
  const entries = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e);
  if (!entries.length) return [...dt.files].map((file) => ({ file, path: [] }));
  const out: DroppedFile[] = [];
  const walk = async (entry: FileSystemEntry, path: string[]): Promise<void> => {
    const inFolder = path.length > 0;
    // Inside a dropped folder, quietly skip hidden files and what isn't an image.
    if (inFolder && isHidden(entry.name)) return;
    if (entry.isFile) {
      const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
      if (!inFolder || isAccepted(file)) out.push({ file, path });
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
        if (!batch.length) break;
        for (const e of batch) await walk(e, [...path, entry.name]);
      }
    }
  };
  for (const e of entries) await walk(e, []);
  return out;
}

/** Files from a folder picker (`webkitdirectory`), with their folders. */
export function filesFromPicker(files: Iterable<File>): DroppedFile[] {
  return [...files]
    .map((file) => ({ file, path: dirsOf(file.webkitRelativePath || file.name) }))
    .filter(({ file, path }) => !path.some(isHidden) && !isHidden(file.name) && isAccepted(file));
}

export const hasFiles = (dt: DataTransfer | null) => !!dt && [...dt.types].includes('Files');
