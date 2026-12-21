import { describe, expect, it } from 'vitest';
import { AccountPrefsStore, isAccountKey, legacyValues, type Prefs } from './accountPrefs';
import { memoryStorage } from './accountPrefsTesting';

function setup(server: Prefs = {}, opts: { failSave?: boolean } = {}) {
  const storage = memoryStorage();
  const saves: Prefs[] = [];
  let timer: (() => void) | null = null;
  const state = { server: { ...server }, failSave: !!opts.failSave };
  const store = new AccountPrefsStore({
    api: {
      load: async () => ({ ...state.server }),
      save: async (c) => {
        if (state.failSave) throw new Error('offline');
        saves.push(c);
        for (const [k, v] of Object.entries(c)) {
          if (v === null) delete state.server[k];
          else state.server[k] = v;
        }
        return { ...state.server };
      },
    },
    storage,
    setTimer: (fn) => {
      timer = fn;
      return 1;
    },
    clearTimer: () => {
      timer = null;
    },
  });
  const tick = async () => {
    const fn = timer;
    timer = null;
    fn?.();
    await new Promise((r) => setTimeout(r, 0));
  };
  return { store, storage, saves, state, tick };
}

describe('isAccountKey', () => {
  it('splits account and device keys', () => {
    expect(isAccountKey('pref.layout')).toBe(true);
    expect(isAccountKey('pref.section.source')).toBe(true);
    expect(isAccountKey('theme')).toBe(true);
    expect(isAccountKey('pref.size')).toBe(false);
    expect(isAccountKey('pref.thumbnails')).toBe(false);
    expect(isAccountKey('sidebar.collapsed')).toBe(false);
    expect(isAccountKey('practice.rail.pose')).toBe(false);
  });
});

describe('AccountPrefsStore', () => {
  it('loads the server copy and caches it per user', async () => {
    const { store, storage } = setup({ 'pref.layout': 'grid' });
    await store.setUser('ann');
    expect(store.get('pref.layout')).toBe('grid');
    expect(JSON.parse(storage.getItem('pinako.account.ann')!)).toEqual({ 'pref.layout': 'grid' });
  });

  it('shows the cached copy before the server answers', async () => {
    const { store, storage } = setup({ 'pref.layout': 'rows' });
    storage.setItem('pinako.account.ann', JSON.stringify({ 'pref.layout': 'list' }));
    const loading = store.setUser('ann');
    expect(store.get('pref.layout')).toBe('list');
    await loading;
    expect(store.get('pref.layout')).toBe('rows');
  });

  it('sends changes together after the debounce, only the changed keys', async () => {
    const { store, saves, tick } = setup({ 'pref.layout': 'grid', 'pref.fit': 'width' });
    await store.setUser('ann');
    store.set('pref.layout', 'rows');
    store.set('pref.wheel', 'navigate');
    expect(saves).toEqual([]);
    await tick();
    expect(saves).toEqual([{ 'pref.layout': 'rows', 'pref.wheel': 'navigate' }]);
  });

  it('removes a key with null', async () => {
    const { store, saves, state, tick } = setup({ 'pref.layout': 'grid' });
    await store.setUser('ann');
    store.set('pref.layout', null);
    expect(store.get('pref.layout')).toBeUndefined();
    await tick();
    expect(saves).toEqual([{ 'pref.layout': null }]);
    expect(state.server).toEqual({});
  });

  it('keeps changes it could not send and sends them with the next load', async () => {
    const { store, storage, state, tick } = setup({ x: 1 });
    await store.setUser('ann');
    state.failSave = true;
    store.set('pref.layout', 'rows');
    await tick();
    expect(JSON.parse(storage.getItem('pinako.account.ann.pending')!)).toEqual({ 'pref.layout': 'rows' });
    state.failSave = false;
    await store.refresh();
    expect(state.server).toEqual({ x: 1, 'pref.layout': 'rows' });
    expect(storage.getItem('pinako.account.ann.pending')).toBeNull();
  });

  it('carries this browser’s values over once when the account has none', async () => {
    const { store, storage, state } = setup({});
    storage.setItem('pinako.pref.layout', JSON.stringify('grid'));
    storage.setItem('pinako.pref.size', JSON.stringify(300)); // device: stays
    storage.setItem('pinako.theme', 'light');
    storage.setItem('pinako.board.minimap', 'off');
    await store.setUser('ann');
    expect(state.server).toEqual({ 'pref.layout': 'grid', theme: 'light', 'board.minimap': false });
  });

  it('does not carry over when the account already has preferences', async () => {
    const { store, storage, state } = setup({ 'pref.fit': 'height' });
    storage.setItem('pinako.pref.layout', JSON.stringify('grid'));
    await store.setUser('ann');
    expect(state.server).toEqual({ 'pref.fit': 'height' });
    expect(store.get('pref.layout')).toBeUndefined();
  });

  it('clears the cached copy on sign-out', async () => {
    const { store, storage } = setup({ 'pref.layout': 'grid' });
    await store.setUser('ann');
    await store.setUser(null);
    expect(storage.getItem('pinako.account.ann')).toBeNull();
    expect(store.get('pref.layout')).toBeUndefined();
  });

  it('keeps unsent changes over the server copy on refresh', async () => {
    const { store, state } = setup({ 'pref.layout': 'grid' });
    await store.setUser('ann');
    store.set('pref.layout', 'rows');
    state.server['pref.fit'] = 'height';
    await store.refresh();
    expect(store.get('pref.layout')).toBe('rows');
    expect(store.get('pref.fit')).toBe('height');
  });

  it('notifies listeners', async () => {
    const { store } = setup();
    let calls = 0;
    store.subscribe(() => calls++);
    store.set('pref.layout', 'rows');
    expect(calls).toBe(1);
  });
});

describe('legacyValues', () => {
  it('skips broken values', () => {
    const storage = memoryStorage();
    storage.setItem('pinako.pref.layout', '{nope');
    storage.setItem('pinako.pref.fit', '"height"');
    expect(legacyValues(storage)).toEqual({ 'pref.fit': 'height' });
  });
});
