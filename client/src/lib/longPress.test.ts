import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOLD_MS, watchLongPress } from './longPress';

// Node has no MouseEvent or PointerEvent.
class FakeEvent extends Event {
  constructor(type: string, init: Record<string, unknown> = {}) {
    super(type, { cancelable: true });
    for (const [k, v] of Object.entries(init)) if (!(k in Event.prototype)) Object.defineProperty(this, k, { value: v });
  }
}

let target: EventTarget;
let stop: () => void;
let menus: number;
let touch = true;
const pointer = (type: string, init: Record<string, unknown> = {}) => target.dispatchEvent(new FakeEvent(type, { isPrimary: true, pointerType: 'touch', clientX: 5, clientY: 5, ...init }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('MouseEvent', FakeEvent);
  touch = true;
  menus = 0;
  target = new EventTarget();
  stop = watchLongPress(target as unknown as Window, () => touch);
  target.addEventListener('contextmenu', () => menus++);
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('watchLongPress', () => {
  it('opens the menu when a finger holds still', () => {
    pointer('pointerdown');
    pointer('pointermove', { clientX: 9 });
    vi.advanceTimersByTime(HOLD_MS);
    expect(menus).toBe(1);
  });

  it.each([
    ['a lifted finger', () => pointer('pointerup')],
    ['a moving finger', () => pointer('pointermove', { clientY: 40 })],
    ['scrolling', () => pointer('scroll')],
    ['a second finger', () => pointer('pointerdown', { isPrimary: false })],
  ])('does nothing for %s', (_, act) => {
    pointer('pointerdown');
    vi.advanceTimersByTime(HOLD_MS / 2);
    act();
    vi.advanceTimersByTime(HOLD_MS);
    expect(menus).toBe(0);
  });

  it("passes the browser's own long press on once", () => {
    pointer('pointerdown');
    vi.advanceTimersByTime(HOLD_MS - 100);
    pointer('contextmenu');
    vi.advanceTimersByTime(HOLD_MS);
    pointer('contextmenu');
    expect(menus).toBe(1);
    pointer('pointerdown');
    pointer('contextmenu');
    expect(menus).toBe(2);
  });

  it('leaves the mouse and desktops alone', () => {
    pointer('pointerdown', { pointerType: 'mouse' });
    vi.advanceTimersByTime(HOLD_MS);
    touch = false;
    pointer('pointerdown');
    vi.advanceTimersByTime(HOLD_MS);
    expect(menus).toBe(0);
    expect(pointer('dragstart')).toBe(true);
  });

  it('stops drags only on touch', () => {
    pointer('pointerdown');
    expect(pointer('dragstart')).toBe(false);
    pointer('pointerdown', { pointerType: 'mouse' });
    expect(pointer('dragstart')).toBe(true);
  });
});
