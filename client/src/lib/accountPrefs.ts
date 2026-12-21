import { useCallback, useSyncExternalStore } from 'react';

/**
 * Preferences that follow the signed-in account.
 *
 * The server keeps them (GET/PATCH /user-preferences); this browser keeps a
 * copy under `pinako.account.<user>` so a page load shows them at once. A
 * change applies here straight away and goes to the server half a second
 * later, together with any other change made meanwhile; only changed keys
 * are sent, and the server merges them. Changes that couldn't be sent wait
 * in `pinako.account.<user>.pending` and go with the next change or load.
 * Other devices pick changes up when their window gets focus.
 *
 * Things that depend on the screen or the connection stay per device: see
 * `useDevicePref` (lib/devicePref.ts) and `isAccountKey` below.
 */

export type Prefs = Record<string, unknown>;

/** Keys that follow the account; everything else is per device. */
const ACCOUNT_KEYS = new Set([
  'theme',
  'pref.layout',
  'pref.listColumns',
  'pref.transparentBg',
  'pref.hoverZoom',
  'pref.dimIdle',
  'pref.includeSubfolders',
  'pref.groupGeneral',
  'pref.subfoldersCollapsed',
  'pref.fit',
  'pref.wheel',
  'pref.sort',
  'pref.tagGroupsCollapsed',
  'pref.notes.shown',
  'pref.uploadFolder',
  'pref.uploadAutotag',
  'practice.source',
  'practice.settings',
  'practice.sound',
  'practice.tools',
  'practice.annotate',
  'practice.rulers',
  'practice.history.period',
  'duplicates.level',
  'duplicates.keepLarger',
  'board.toolStyle',
  'board.export',
  'board.minimap',
  'shortcuts',
]);
const ACCOUNT_PREFIXES = ['pref.section.'];

export const isAccountKey = (key: string) => ACCOUNT_KEYS.has(key) || ACCOUNT_PREFIXES.some((p) => key.startsWith(p));

export interface PrefsApi {
  load: () => Promise<Prefs>;
  save: (changes: Prefs) => Promise<Prefs>;
}

export interface StoreDeps {
  api: PrefsApi;
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (t: unknown) => void;
  debounceMs?: number;
}

const json = (raw: string | null): unknown => {
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
};

/** This browser's values from before #140, for the first sign-in after it ships. */
export function legacyValues(storage: StoreDeps['storage']): Prefs {
  const out: Prefs = {};
  for (let i = 0; i < storage.length; i++) {
    const full = storage.key(i);
    if (!full?.startsWith('pinako.')) continue;
    const key = full.slice('pinako.'.length);
    if (!isAccountKey(key)) continue;
    const raw = storage.getItem(full);
    if (key === 'theme') out.theme = raw;
    else if (key === 'board.minimap') out[key] = raw !== 'off';
    else {
      const v = json(raw);
      if (v !== undefined) out[key] = v;
    }
  }
  return out;
}

export class AccountPrefsStore {
  private user: string | null = null;
  private values: Prefs = {};
  private pending: Prefs = {};
  private timer: unknown = null;
  private generation = 0;
  private listeners = new Set<() => void>();
  /** Bumped on every change, so useSyncExternalStore sees a new snapshot. */
  private version = 0;

  constructor(private deps: StoreDeps) {}

  private cacheKey = () => `pinako.account.${this.user}`;
  private pendingKey = () => `pinako.account.${this.user}.pending`;

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  getVersion = () => this.version;

  private notify() {
    this.version++;
    this.listeners.forEach((l) => l());
  }

  private persist() {
    if (!this.user) return;
    try {
      this.deps.storage.setItem(this.cacheKey(), JSON.stringify(this.values));
      if (Object.keys(this.pending).length) this.deps.storage.setItem(this.pendingKey(), JSON.stringify(this.pending));
      else this.deps.storage.removeItem(this.pendingKey());
    } catch {
      /* storage full or blocked: the server copy still has them */
    }
  }

  get(key: string): unknown {
    return this.values[key];
  }

  currentUser() {
    return this.user;
  }

  /** Follow the signed-in user; null when signed out. */
  async setUser(user: string | null) {
    if (user === this.user) return;
    const before = this.user;
    this.generation++;
    if (this.timer !== null) this.deps.clearTimer(this.timer);
    this.timer = null;
    if (before) {
      // signing out (or a rename): the next person here must not get these
      this.deps.storage.removeItem(`pinako.account.${before}`);
      this.deps.storage.removeItem(`pinako.account.${before}.pending`);
    }
    this.user = user;
    this.values = {};
    this.pending = {};
    if (user) {
      const cached = json(this.deps.storage.getItem(this.cacheKey()));
      const pending = json(this.deps.storage.getItem(this.pendingKey()));
      if (cached && typeof cached === 'object') this.values = cached as Prefs;
      if (pending && typeof pending === 'object') this.pending = pending as Prefs;
    }
    this.notify();
    if (user) await this.refresh(true);
  }

  /** Fetch the server copy; it wins, apart from changes not sent yet. */
  async refresh(first = false) {
    const gen = this.generation;
    if (!this.user) return;
    let server: Prefs;
    try {
      server = await this.deps.api.load();
    } catch {
      return;
    }
    if (gen !== this.generation) return;
    if (first && !Object.keys(server).length) {
      // the account has nothing yet: carry this browser's values over once
      const carried = { ...legacyValues(this.deps.storage), ...this.values };
      if (Object.keys(carried).length) this.pending = { ...carried, ...this.pending };
    }
    const values: Prefs = { ...server };
    for (const [k, v] of Object.entries(this.pending)) {
      if (v === null) delete values[k];
      else values[k] = v;
    }
    this.values = values;
    this.persist();
    this.notify();
    if (Object.keys(this.pending).length) await this.flush();
  }

  set(key: string, value: unknown) {
    if (value === undefined) value = null;
    if (value === null) delete this.values[key];
    else this.values = { ...this.values, [key]: value };
    this.pending = { ...this.pending, [key]: value };
    this.persist();
    this.notify();
    if (!this.user) return;
    if (this.timer !== null) this.deps.clearTimer(this.timer);
    this.timer = this.deps.setTimer(() => {
      this.timer = null;
      void this.flush();
    }, this.deps.debounceMs ?? 500);
  }

  /** Send changes now (e.g. before signing out). */
  async flush() {
    if (!this.user || !Object.keys(this.pending).length) return;
    if (this.timer !== null) this.deps.clearTimer(this.timer);
    this.timer = null;
    const gen = this.generation;
    const sending = this.pending;
    this.pending = {};
    try {
      await this.deps.api.save(sending);
    } catch {
      // offline: keep them for the next change or load; newer changes win
      if (gen === this.generation) this.pending = { ...sending, ...this.pending };
    }
    if (gen === this.generation) this.persist();
  }
}

let store: AccountPrefsStore | null = null;
// Modules loaded before the store exists (e.g. the upload queue) can still listen.
const appListeners = new Set<() => void>();

/** The app's store; set up by lib/accountPrefsSetup.ts. */
export function setAccountPrefsStore(s: AccountPrefsStore) {
  store = s;
  s.subscribe(() => appListeners.forEach((l) => l()));
}
export function accountPrefs(): AccountPrefsStore | null {
  return store;
}

/** The account's value for `key`, or undefined (not loaded, signed out, never set). */
export const readAccountPref = (key: string): unknown => store?.get(key);
export const writeAccountPref = (key: string, value: unknown) => store?.set(key, value);
export const subscribeAccountPrefs = (l: () => void) => {
  appListeners.add(l);
  return () => {
    appListeners.delete(l);
  };
};

const version = () => store?.getVersion() ?? 0;

/**
 * useState for a preference that follows the account. `valid` drops a value
 * of the wrong shape (e.g. a column that no longer exists) to the default.
 */
export function useAccountPref<T>(key: string, initial: T, valid?: (v: unknown) => boolean): [T, (v: T | ((prev: T) => T)) => void] {
  useSyncExternalStore(subscribeAccountPrefs, version);
  const read = (): T => {
    const v = store?.get(key);
    if (v === undefined || v === null) return initial;
    if (valid && !valid(v)) return initial;
    return v as T;
  };
  const value = read();
  const set = useCallback(
    (v: T | ((prev: T) => T)) => {
      const cur = store?.get(key);
      const prev = cur === undefined || cur === null ? initial : (cur as T);
      store?.set(key, typeof v === 'function' ? (v as (p: T) => T)(prev) : v);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  return [value, set];
}
