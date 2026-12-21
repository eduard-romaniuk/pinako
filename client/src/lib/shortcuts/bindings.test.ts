import { beforeEach, describe, expect, it, vi } from 'vitest';

const prefs = new Map<string, unknown>();
const listeners = new Set<() => void>();
vi.mock('@/lib/accountPrefs', () => ({
  readAccountPref: (k: string) => prefs.get(k),
  writeAccountPref: (k: string, v: unknown) => {
    if (v === null) prefs.delete(k);
    else prefs.set(k, v);
    listeners.forEach((l) => l());
  },
  subscribeAccountPrefs: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
}));

const { SHORTCUTS, EDITABLE, overlaps } = await import('./actions');
const { bindingOf, checkKey, isChanged, keyHint, matches, menuKey, resetAllShortcuts, resetShortcut, resolve, setRecordingKeys, setShortcut, shownKeys, validOverrides } = await import('./bindings');
const { bindingFromEvent, bindingString, eventCode, formatBinding, parseBinding, refusal, browserKey, setKeyboardLayout } = await import('./keys');

const ev = (key: string, code: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>> = {}) => ({
  key,
  code,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

beforeEach(() => {
  prefs.clear();
  setKeyboardLayout(null);
  setRecordingKeys(false);
});

describe('keys', () => {
  it('reads and writes bindings', () => {
    expect(parseBinding('Ctrl+Shift+KeyG')).toEqual({ ctrl: true, alt: false, shift: true, code: 'KeyG' });
    expect(parseBinding('Hyper+KeyG')).toBeNull();
    expect(bindingString({ ctrl: true, alt: true, shift: true, code: 'Digit1' })).toBe('Ctrl+Alt+Shift+Digit1');
  });

  it('names keys', () => {
    expect(formatBinding(parseBinding('Shift+KeyR')!)).toBe('Shift + R');
    expect(formatBinding(parseBinding('BracketLeft')!)).toBe('[');
    expect(formatBinding(parseBinding('Ctrl+Slash')!)).toBe('Ctrl + /');
    expect(formatBinding(parseBinding('Digit0')!)).toBe('0');
  });

  it('names a key as the keyboard layout prints it', () => {
    setKeyboardLayout(new Map([['KeyG', 'п']]));
    expect(formatBinding(parseBinding('KeyG')!)).toBe('П');
    expect(formatBinding(parseBinding('Tab')!)).toBe('Tab');
  });

  it('takes the physical key, the number pad as digits, and the character when there is no code', () => {
    expect(eventCode({ key: 'п', code: 'KeyG' })).toBe('KeyG');
    expect(eventCode({ key: 'Insert', code: 'Numpad0' })).toBe('Digit0');
    expect(eventCode({ key: 'g' })).toBe('KeyG');
    expect(eventCode({ key: '/' })).toBe('Slash');
  });

  it('makes a binding from a key press, not from a modifier alone', () => {
    expect(bindingFromEvent(ev('Shift', 'ShiftLeft', { shiftKey: true }))).toBeNull();
    expect(bindingFromEvent(ev('R', 'KeyR', { shiftKey: true, metaKey: true }))).toEqual({ ctrl: true, alt: false, shift: true, code: 'KeyR' });
  });

  it('refuses keys the app or the browser keep', () => {
    expect(refusal(parseBinding('Escape')!)).toMatch(/usual job/);
    expect(refusal(parseBinding('Shift+ArrowLeft')!)).toMatch(/usual job/);
    expect(refusal(parseBinding('Ctrl+KeyZ')!)).toMatch(/usual job/);
    expect(refusal(parseBinding('Ctrl+Shift+KeyZ')!)).toMatch(/usual job/);
    expect(refusal(parseBinding('Ctrl+KeyW')!)).toMatch(/browser/);
    expect(refusal(parseBinding('KeyZ')!)).toBeNull();
    expect(refusal(parseBinding('Ctrl+KeyK')!)).toBeNull();
  });

  it('names the browser key a shortcut would replace', () => {
    expect(browserKey(parseBinding('F5')!)).toBe('Reload');
    expect(browserKey(parseBinding('KeyG')!)).toBeNull();
  });
});

describe('the action list', () => {
  it('gives every editable action a valid default that is not refused', () => {
    for (const a of EDITABLE) {
      const b = parseBinding(a.bind!);
      expect(b, a.id).not.toBeNull();
      expect(refusal(b!), a.id).toBeNull();
    }
  });

  it('has no two defaults on one key where both work', () => {
    for (const a of EDITABLE)
      for (const o of EDITABLE) if (a.id < o.id && overlaps(a.context, o.context)) expect(a.bind === o.bind, `${a.id} and ${o.id}`).toBe(false);
  });

  it('keeps the practice session apart from the app-wide keys', () => {
    expect(overlaps('practice', 'anywhere')).toBe(false);
    expect(overlaps('practice', 'annotate')).toBe(true);
    expect(overlaps('item', 'board')).toBe(false);
    expect(overlaps('item', 'anywhere')).toBe(true);
  });

  it('has about 70 actions, most of them editable', () => {
    expect(SHORTCUTS.length).toBeGreaterThan(60);
    expect(EDITABLE.length).toBeGreaterThan(50);
  });
});

describe('the user\u2019s keys', () => {
  it('uses the defaults', () => {
    expect(matches(ev('g', 'KeyG'), 'item.grayscale')).toBe(true);
    expect(matches(ev('G', 'KeyG', { shiftKey: true }), 'item.grayscale')).toBe(false);
    expect(matches(ev('R', 'KeyR', { shiftKey: true }), 'item.rotateBack')).toBe(true);
    expect(matches(ev('j', 'KeyJ', { metaKey: true }), 'anywhere.goto')).toBe(true);
  });

  it('works on another keyboard layout', () => {
    expect(matches(ev('п', 'KeyG'), 'item.grayscale')).toBe(true);
  });

  it('follows a changed key', () => {
    setShortcut('item.grayscale', parseBinding('KeyB'));
    expect(matches(ev('b', 'KeyB'), 'item.grayscale')).toBe(true);
    expect(matches(ev('g', 'KeyG'), 'item.grayscale')).toBe(false);
    expect(keyHint('item.grayscale')).toBe('B');
    expect(isChanged('item.grayscale')).toBe(true);
    expect(prefs.get('shortcuts')).toEqual({ 'item.grayscale': 'KeyB' });
  });

  it('can leave an action without a key', () => {
    setShortcut('item.notes', null);
    expect(bindingOf('item.notes')).toBeNull();
    expect(keyHint('item.notes')).toBe('');
    expect(menuKey('item.notes')).toBeUndefined();
    expect(shownKeys(SHORTCUTS.find((a) => a.id === 'item.notes')!)).toEqual([]);
  });

  it('takes the key away from the action that had it', () => {
    setShortcut('item.rotate', parseBinding('KeyG'));
    expect(bindingOf('item.grayscale')).toBeNull();
    expect(bindingString(bindingOf('item.rotate')!)).toBe('KeyG');
    // the board's G-less tools are elsewhere and keep their keys
    expect(bindingString(bindingOf('board.hand')!)).toBe('KeyH');
  });

  it('takes an app-wide key away from a page', () => {
    setShortcut('anywhere.upload', parseBinding('KeyG'));
    expect(bindingOf('item.grayscale')).toBeNull();
    // the practice session has its own keys
    expect(bindingString(bindingOf('practice.grayscale')!)).toBe('KeyG');
  });

  it('lets the user\u2019s choice win over a default that lands on it', () => {
    expect(resolve({ 'item.rotate': 'KeyG' }).get('item.grayscale')).toBeNull();
    expect(resolve({}).get('item.grayscale')).toBe('KeyG');
  });

  it('says what a key would take', () => {
    const c = checkKey('item.rotate', parseBinding('KeyG')!);
    expect(c.refused).toBeUndefined();
    if (c.refused === undefined) expect(c.takes).toEqual(['item.grayscale']);
    expect(checkKey('board.select', parseBinding('Space')!).refused).toMatch(/fixed job/);
    expect(checkKey('item.grayscale', parseBinding('Escape')!).refused).toMatch(/usual job/);
    const same = checkKey('item.grayscale', parseBinding('KeyG')!);
    if (same.refused === undefined) expect(same.same).toBe(true);
    const f5 = checkKey('item.grayscale', parseBinding('F5')!);
    if (f5.refused === undefined) expect(f5.browser).toBe('Reload');
  });

  it('puts keys back', () => {
    setShortcut('item.rotate', parseBinding('KeyG'));
    resetShortcut('item.rotate');
    // the action that lost its key stays without one until it is put back too
    expect(prefs.get('shortcuts')).toEqual({ 'item.grayscale': null });
    expect(bindingOf('item.grayscale')).toBeNull();
    resetShortcut('item.grayscale');
    expect(bindingString(bindingOf('item.grayscale')!)).toBe('KeyG');
    setShortcut('item.rotate', parseBinding('KeyG'));
    resetAllShortcuts();
    expect(prefs.has('shortcuts')).toBe(false);
    expect(isChanged('item.grayscale')).toBe(false);
  });

  it('drops what it does not know', () => {
    expect(validOverrides({ 'item.grayscale': 'Shift+KeyG', 'item.nothing': 'KeyX', 'item.back': 'KeyX', 'item.notes': 3 })).toEqual({ 'item.grayscale': 'Shift+KeyG' });
    expect(validOverrides('nope')).toEqual({});
  });

  it('fires nothing while a new key is being recorded', () => {
    setRecordingKeys(true);
    expect(matches(ev('g', 'KeyG'), 'item.grayscale')).toBe(false);
  });

  it('shows a linked action\u2019s key', () => {
    setShortcut('practice.annotate', parseBinding('KeyN'));
    expect(shownKeys(SHORTCUTS.find((a) => a.id === 'annotate.close')!)).toEqual([['N'], ['Esc']]);
  });
});
