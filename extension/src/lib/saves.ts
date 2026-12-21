import type { Target } from './send';

/** A save that runs in the background (a page, or images picked on one), listed in the popup. */
export interface SaveRecord {
  id: string;
  title: string;
  /** What was sent first; "Save 200 more" goes on from it. */
  target: Target;
  /** Images picked (1 for a page). */
  count: number;
  state: 'running' | 'done' | 'stopped' | 'failed' | 'interrupted';
  /** Images found so far and how many were dealt with (picked images sent, for a batch). */
  found: number;
  checked: number;
  saved: number;
  already: number;
  failed: number;
  /** The page has more images, from this one. */
  next?: number;
  /** Pinako's background save, to follow it after the browser restarts. */
  job?: string;
  /** The result in words. */
  summary?: string;
  tone?: 'ok' | 'warn' | 'bad';
  startedAt: number;
  endedAt?: number;
}

export const SAVES_KEY = 'saves';
const KEEP = 20;
/** Finished saves stay in the list this long. */
export const SHOW_FINISHED_MS = 24 * 60 * 60 * 1000;

export interface Store {
  get: () => Promise<SaveRecord[]>;
  set: (list: SaveRecord[]) => Promise<void>;
}

export const chromeStore: Store = {
  get: async () => ((await chrome.storage.local.get(SAVES_KEY))[SAVES_KEY] as SaveRecord[] | undefined) ?? [],
  set: (list) => chrome.storage.local.set({ [SAVES_KEY]: list }),
};

/** Changes one after another, so two saves updating at once don't undo each other. */
export function savesStore(store: Store = chromeStore) {
  let chain: Promise<unknown> = Promise.resolve();
  const change = <T>(fn: (list: SaveRecord[]) => [SaveRecord[], T]): Promise<T> => {
    const run = chain.then(async () => {
      const [list, out] = fn(await store.get());
      await store.set(list);
      return out;
    });
    chain = run.catch(() => undefined);
    return run;
  };
  return {
    list: () => chain.then(() => store.get()),
    put: (rec: SaveRecord) => change((list) => [[rec, ...list.filter((r) => r.id !== rec.id)].slice(0, KEEP), undefined]),
    update: (id: string, patch: Partial<SaveRecord>) =>
      change((list) => {
        const i = list.findIndex((r) => r.id === id);
        if (i < 0) return [list, undefined];
        const rec = { ...list[i]!, ...patch };
        const copy = [...list];
        copy[i] = rec;
        return [copy, rec as SaveRecord | undefined];
      }),
    clearFinished: () => change((list) => [list.filter((r) => r.state === 'running'), undefined]),
  };
}

/** Running saves first, then finished ones from the last day, newest first. */
export function visibleSaves(list: readonly SaveRecord[], now = Date.now()): SaveRecord[] {
  const running = list.filter((r) => r.state === 'running');
  const finished = list.filter((r) => r.state !== 'running' && now - (r.endedAt ?? r.startedAt) < SHOW_FINISHED_MS);
  return [...running, ...finished];
}

/** "Saved 120 of 200" while running. */
export function progressText(r: SaveRecord): string {
  if (r.count > 1) return `${r.checked} of ${r.count} sent`;
  if (r.found > 1) return `Saved ${r.checked} of ${r.found} so far`;
  return 'Looking for images…';
}

export function progressShare(r: SaveRecord): number | null {
  const total = r.count > 1 ? r.count : r.found;
  return total > 1 ? Math.min(1, r.checked / total) : null;
}
