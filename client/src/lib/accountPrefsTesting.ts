import { AccountPrefsStore, setAccountPrefsStore, type Prefs, type StoreDeps } from './accountPrefs';

/** A Storage kept in memory, for tests. */
export function memoryStorage(): StoreDeps['storage'] & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, String(v)),
    removeItem: (k) => void data.delete(k),
    key: (i) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  };
}

/** Install an app store with no server and no user, for tests of modules that use account prefs. */
export function installTestAccountPrefs(): AccountPrefsStore {
  const server: Prefs = {};
  const store = new AccountPrefsStore({
    api: { load: async () => ({ ...server }), save: async (c) => Object.assign(server, c) },
    storage: memoryStorage(),
    setTimer: () => null,
    clearTimer: () => {},
  });
  setAccountPrefsStore(store);
  return store;
}
