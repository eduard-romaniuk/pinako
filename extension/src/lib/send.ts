import { ApiError, UnreachableError, call, type FolderInfo, type FromBrowserResult, type MicroItem } from './api';
import type { Connection } from './connection';
import { isWebUrl } from './url';
import { notSaved, savedTitle } from './words';

/** What to save: a page, or an image on it, and where to put it. */
export interface Target {
  page: string;
  /** The image picked on the page; none to save the page's images. */
  image?: string;
  /** The link around the image: the post a thumbnail in a list leads to. */
  link?: string;
  /** Go on with a page's images from this one (after a send that stopped at the limit). */
  first?: number;
  /** The page's title, for lists of waiting items. */
  title?: string;
  folderId?: number;
  /** The folder's name: shown in messages, and used to find the folder when only the name is known. */
  folderName?: string;
  tags?: string[];
  force?: boolean;
}

export type Outcome =
  | {
      kind: 'saved';
      items: MicroItem[];
      alreadySaved: MicroItem[];
      fromBrowser: boolean;
      folderMissing: boolean;
      /** Images that couldn't be saved. */
      failed: number;
      /** Saved as shown on the page, likely a smaller copy. */
      smallCopy: boolean;
      /** The page has more images, from this one. */
      next?: number;
      /** Stopped when asked to. */
      stopped: boolean;
    }
  | { kind: 'already'; items: MicroItem[]; sameFile: boolean }
  | { kind: 'queued' }
  | { kind: 'needs-permission' }
  | { kind: 'not-connected' }
  | { kind: 'signed-out' }
  | { kind: 'error'; message: string };

export interface SendDeps {
  connection: () => Promise<Connection | null>;
  hasAllSites: () => Promise<boolean>;
  /** Download an image in the browser, with the page as referrer. */
  fetchImage: (image: string, page: string) => Promise<Blob>;
  /** Keep a send for later; false when the waiting list is full. */
  enqueue: (target: Target, blob: Blob | null) => Promise<boolean>;
  fetcher?: typeof fetch;
  /** How far a long save got. */
  onProgress?: (found: number, checked: number, job: string | null) => void;
  sleep?: (ms: number) => Promise<void>;
}

export interface SendOptions {
  /** A file the browser already downloaded (a kept send). */
  blob?: Blob | null;
  /** Keep the send when Pinako can't be reached (off when delivering kept sends). */
  queue?: boolean;
}

async function upload(c: Connection, blob: Blob, fetcher?: typeof fetch): Promise<string> {
  const made = await call<{ token: string }>(c, 'POST', '/uploads', { files: { content: blob } }, fetcher);
  return made.token;
}

/** The folder to file into: by id, else by name (a send kept while Pinako was away). */
async function resolveFolder(c: Connection, t: Target, fetcher?: typeof fetch): Promise<{ id?: number; missing: boolean }> {
  if (t.folderId === undefined && !t.folderName) return { missing: false };
  const list = await call<{ results: FolderInfo[] }>(c, 'GET', '/folders', {}, fetcher);
  const regular = list.results.filter((f) => f.kind === 'folder');
  const byId = t.folderId !== undefined ? regular.find((f) => f.id === t.folderId) : undefined;
  const found = byId ?? regular.find((f) => f.name.toLowerCase() === t.folderName?.trim().toLowerCase());
  return found ? { id: found.id, missing: false } : { missing: true };
}

/** Pinako stopped answering for this long during a save: give up waiting. */
export const LOST_AFTER_MS = 60_000;
const POLL_PAUSE_MS = 1000;

export class LostSaveError extends Error {}

/** Ask how a save is going until it's done (each question is short, so the browser doesn't cut it off). */
export async function follow(c: Connection, first: FromBrowserResult, deps: SendDeps): Promise<FromBrowserResult> {
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let r = first;
  let lostSince: number | null = null;
  while (!r.done) {
    deps.onProgress?.(r.found, r.checked, r.job);
    try {
      r = await call<FromBrowserResult>(c, 'GET', `/items/from-browser/${encodeURIComponent(r.job ?? '')}`, {}, deps.fetcher);
      lostSince = null;
    } catch (ex) {
      if (ex instanceof ApiError && ex.status === 404 && /JobNotFound/.test(ex.name)) {
        throw new LostSaveError('Pinako restarted while saving. Check your Inbox and send again what is missing.');
      }
      const away = ex instanceof UnreachableError || (ex instanceof ApiError && ex.status >= 502 && ex.status <= 504);
      if (!away) throw ex;
      lostSince ??= Date.now();
      if (Date.now() - lostSince > LOST_AFTER_MS) throw new LostSaveError('Lost contact with Pinako while saving. Check your Inbox and send again what is missing.');
      await sleep(POLL_PAUSE_MS);
    }
  }
  return r;
}

function friendly(ex: ApiError): string {
  if (ex.status === 404 && /not ?found/i.test(ex.name) && !ex.extra.description) return 'Update Pinako to use this extension.';
  if (ex.name === 'AuthError') return "Your account isn't allowed to save items from links.";
  return ex.message;
}

/**
 * Send to Pinako. Pinako fetches the page or image itself; when it can't and
 * the image can come from the browser, the browser downloads and uploads it.
 * When Pinako can't be reached at all, the send is kept for later.
 */
export async function send(target: Target, deps: SendDeps, opts: SendOptions = {}): Promise<Outcome> {
  const c = await deps.connection();
  if (!c) return { kind: 'not-connected' };
  const keep = async (): Promise<Outcome> => {
    if (opts.queue === false) throw new UnreachableError();
    let blob = opts.blob ?? null;
    // keep the file itself too, in case the page needs a login later
    if (!blob && target.image && (await deps.hasAllSites())) blob = await deps.fetchImage(target.image, target.page).catch(() => null);
    if (!blob && target.image && !isWebUrl(target.image)) return { kind: 'error', message: "Pinako can't be reached, and this image can't be kept." };
    return (await deps.enqueue(target, blob)) ? { kind: 'queued' } : { kind: 'error', message: 'Pinako can’t be reached, and the waiting list is full.' };
  };
  try {
    const folder = await resolveFolder(c, target, deps.fetcher);
    const body = {
      page: target.page,
      image: target.image || undefined,
      link: (target.image && target.link) || undefined,
      first: !target.image && target.first && target.first > 1 ? target.first : undefined,
      tags: target.tags?.length ? target.tags : undefined,
      folders: folder.id !== undefined ? [folder.id] : undefined,
      force: target.force || undefined,
    };
    let fromBrowser = false;
    let result: FromBrowserResult;
    const post = async (extra: Record<string, unknown> = {}) =>
      follow(c, await call<FromBrowserResult>(c, 'POST', '/items/from-browser', { body: { ...body, ...extra } }, deps.fetcher), deps);
    const viaBrowser = async (blob: Blob) => {
      fromBrowser = true;
      const contentToken = await upload(c, blob, deps.fetcher);
      return post({ contentToken });
    };
    if (opts.blob && target.image && !isWebUrl(target.image)) {
      result = await viaBrowser(opts.blob);
    } else {
      try {
        result = await post();
      } catch (ex) {
        if (!(ex instanceof ApiError && ex.name === 'SiteFetchError' && ex.extra.canSendFromBrowser && target.image)) throw ex;
        let blob = opts.blob ?? null;
        if (!blob) {
          if (isWebUrl(target.image) && !(await deps.hasAllSites())) return { kind: 'needs-permission' };
          try {
            blob = await deps.fetchImage(target.image, target.page);
          } catch {
            return { kind: 'error', message: "The image couldn't be downloaded." };
          }
        }
        result = await viaBrowser(blob);
      }
    }
    const items = result.items ?? [];
    const alreadySaved = result.alreadySaved ?? [];
    const failed = result.failed ?? 0;
    const next = result.next ?? undefined;
    const stopped = !!result.stopped;
    if (!items.length && alreadySaved.length && !failed && !next && !stopped) return { kind: 'already', items: alreadySaved, sameFile: !!result.sameFile };
    return { kind: 'saved', items, alreadySaved, fromBrowser, folderMissing: folder.missing, failed, smallCopy: !!result.smallCopy, next, stopped };
  } catch (ex) {
    if (ex instanceof LostSaveError) return { kind: 'error', message: ex.message };
    if (ex instanceof UnreachableError) return keep();
    if (ex instanceof ApiError) {
      if (ex.status === 401) return { kind: 'signed-out' };
      return { kind: 'error', message: friendly(ex) };
    }
    return { kind: 'error', message: (ex as Error)?.message || 'Something went wrong.' };
  }
}

/** The words for an outcome, for the message on the page and the waiting list. */
export function describe(o: Outcome, folderName?: string): { title: string; detail: string; tone: 'ok' | 'warn' | 'bad' } {
  const where = folderName && !(o.kind === 'saved' && o.folderMissing) ? folderName : 'Inbox';
  switch (o.kind) {
    case 'saved': {
      const n = o.items.length;
      const title = o.stopped
        ? savedTitle(n, { stopped: true })
        : n === 0 ? (o.failed ? "Couldn't save" : 'Nothing new saved') : n === 1 ? `Saved to ${where}` : savedTitle(n, { where });
      const parts: string[] = [];
      if (o.smallCopy) parts.push('probably a smaller copy: send it from its own page for the original');
      if (n === 1 && o.items[0]!.tagCount) parts.push(`with ${o.items[0]!.tagCount} tag${o.items[0]!.tagCount === 1 ? '' : 's'}`);
      if (o.fromBrowser) parts.push('sent from the browser');
      parts.push(...notSaved(o.alreadySaved.length, o.failed));
      if (o.folderMissing && folderName) parts.push(`the folder ${folderName} is gone`);
      if (o.next) parts.push('the page has more images');
      const tone = n === 0 && o.failed && !o.stopped ? 'bad' : o.stopped || o.smallCopy || o.failed || n === 0 ? 'warn' : 'ok';
      return { title, detail: parts.join(' · '), tone };
    }
    case 'already': {
      const item = o.items[0]!;
      if (item.trashedTime) return { title: 'In the Trash', detail: 'Saved before, then moved to the Trash.', tone: 'warn' };
      const place = item.inbox || !item.folders.length ? 'in the Inbox' : `in ${item.folders.map((f) => f.name).join(', ')}`;
      const when = new Date(item.creationTime).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
      return {
        title: o.sameFile ? 'This exact file is already in your library' : 'Already in your library',
        detail: o.items.length > 1 ? `${o.items.length} items` : `Saved ${when}, ${place}`,
        tone: 'warn',
      };
    }
    case 'queued':
      return { title: "Pinako can't be reached", detail: 'Kept it. It will be sent when Pinako is back.', tone: 'warn' };
    case 'needs-permission':
      return { title: "Pinako couldn't fetch this image", detail: 'The browser can send it if you allow it to read images on sites.', tone: 'warn' };
    case 'not-connected':
      return { title: 'Connect the extension to Pinako', detail: 'Enter your Pinako address and sign in.', tone: 'bad' };
    case 'signed-out':
      return { title: 'Signed out of Pinako', detail: 'Sign in again to keep saving.', tone: 'bad' };
    case 'error':
      return { title: "Couldn't save", detail: o.message, tone: 'bad' };
  }
}
