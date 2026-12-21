import { beforeEach, describe, expect, it } from 'vitest';
import { groupsFor, SHORTCUTS, showsAnywhere, type ShortcutContext } from './actions';
import { shownKeys } from './bindings';
import { cheatsheetBlur, cheatsheetKeyDown, cheatsheetKeyUp, cheatsheetState, PEEK_MS, registerCheatsheetHost, resetCheatsheet } from './cheatsheet';
import { currentShortcutContext, pushShortcutContext } from './context';

const key = (k: string, mods: Partial<KeyboardEvent> = {}) => {
  let prevented = false;
  const e = {
    key: k,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    preventDefault: () => {
      prevented = true;
    },
    ...mods,
  } as unknown as KeyboardEvent;
  return { e, prevented: () => prevented };
};

describe('shortcut list', () => {
  it('has unique ids', () => {
    const ids = SHORTCUTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('never gives one key to two actions in the same context', () => {
    const seen = new Map<string, string>();
    for (const a of SHORTCUTS) {
      for (const combo of shownKeys(a)) {
        const k = `${a.context}:${combo.join('+')}`;
        expect(seen.get(k), `${k} is ${seen.get(k)} and ${a.id}`).toBeUndefined();
        seen.set(k, a.id);
      }
    }
  });

  it('lists the merged tile size row once', () => {
    const rows = SHORTCUTS.filter((a) => a.context === 'itemList' && a.label === 'Tile size');
    expect(rows).toHaveLength(1);
    expect(shownKeys(rows[0]!)).toEqual([['Ctrl', 'Wheel'], ['Ctrl', '=', '–']]);
  });

  it('has no plain click or drag rows', () => {
    for (const a of SHORTCUTS) for (const combo of shownKeys(a)) expect(['Click', 'Double-click', 'Drag']).not.toContain(combo.join('+'));
  });

  it('groups a context in list order', () => {
    expect(groupsFor('itemList').map((g) => g.title)).toEqual(['Select', 'Open', 'Edit', 'View', 'Mouse']);
    expect(groupsFor('anywhere').map((g) => g.title)).toEqual(['Anywhere']);
  });

  it('has a list for every page with keys', () => {
    for (const c of ['itemList', 'lightbox', 'item', 'board', 'practice', 'annotate', 'goto'] as ShortcutContext[]) expect(groupsFor(c).length).toBeGreaterThan(0);
  });

  it('leaves the app-wide keys out of the practice session', () => {
    expect(showsAnywhere('practice')).toBe(false);
    expect(showsAnywhere('annotate')).toBe(false);
    expect(showsAnywhere('item')).toBe(true);
  });
});

describe('shortcut context', () => {
  it('is the last one shown, and falls back when it goes', () => {
    expect(currentShortcutContext()).toBe('anywhere');
    const list = pushShortcutContext('itemList');
    const lightbox = pushShortcutContext('lightbox');
    expect(currentShortcutContext()).toBe('lightbox');
    lightbox();
    expect(currentShortcutContext()).toBe('itemList');
    list();
    expect(currentShortcutContext()).toBe('anywhere');
  });

  it('keeps the right one when an earlier one goes first', () => {
    const list = pushShortcutContext('itemList');
    const goTo = pushShortcutContext('goto');
    list();
    expect(currentShortcutContext()).toBe('goto');
    goTo();
  });
});

describe('F1', () => {
  let unhost: () => void;
  beforeEach(() => {
    resetCheatsheet();
    unhost = registerCheatsheetHost();
  });

  it('pins the card on a quick tap', () => {
    const down = key('F1');
    expect(cheatsheetKeyDown(down.e, 0)).toBe(true);
    expect(down.prevented()).toBe(true);
    expect(cheatsheetState()).toBe('held');
    cheatsheetKeyUp(key('F1').e, PEEK_MS - 1);
    expect(cheatsheetState()).toBe('pinned');
    cheatsheetKeyDown(key('F1').e, 1000);
    expect(cheatsheetState()).toBe('closed');
  });

  it('shows the card only while held', () => {
    cheatsheetKeyDown(key('F1').e, 0);
    cheatsheetKeyDown(key('F1', { repeat: true }).e, 200);
    cheatsheetKeyDown(key('F1', { repeat: true }).e, 400);
    expect(cheatsheetState()).toBe('held');
    cheatsheetKeyUp(key('F1').e, PEEK_MS + 100);
    expect(cheatsheetState()).toBe('closed');
  });

  it('ends a peek when the window loses focus', () => {
    cheatsheetKeyDown(key('F1').e, 0);
    cheatsheetBlur();
    expect(cheatsheetState()).toBe('closed');
  });

  it('keeps a pinned card open when the window loses focus', () => {
    cheatsheetKeyDown(key('F1').e, 0);
    cheatsheetKeyUp(key('F1').e, 10);
    cheatsheetBlur();
    expect(cheatsheetState()).toBe('pinned');
  });

  it('closes on Esc and keeps Esc from the page', () => {
    cheatsheetKeyDown(key('F1').e, 0);
    cheatsheetKeyUp(key('F1').e, 10);
    const esc = key('Escape');
    expect(cheatsheetKeyDown(esc.e, 20)).toBe(true);
    expect(cheatsheetState()).toBe('closed');
  });

  it('closes a pinned card on another key and lets the key through', () => {
    cheatsheetKeyDown(key('F1').e, 0);
    cheatsheetKeyUp(key('F1').e, 10);
    expect(cheatsheetKeyDown(key('Shift').e, 20)).toBe(false);
    expect(cheatsheetState()).toBe('pinned');
    expect(cheatsheetKeyDown(key('g').e, 30)).toBe(false);
    expect(cheatsheetState()).toBe('closed');
  });

  it('leaves other keys alone while closed', () => {
    expect(cheatsheetKeyDown(key('Escape').e, 0)).toBe(false);
    expect(cheatsheetKeyDown(key('F1', { ctrlKey: true }).e, 0)).toBe(false);
  });

  it('does nothing outside the app but still blocks the browser help', () => {
    unhost();
    const down = key('F1');
    expect(cheatsheetKeyDown(down.e, 0)).toBe(true);
    expect(down.prevented()).toBe(true);
    expect(cheatsheetState()).toBe('closed');
  });
});
