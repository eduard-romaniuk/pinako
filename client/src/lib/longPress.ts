import { isTouch } from './device';

/*
 * The touch rules every part of the app shares, in one place:
 * - holding a finger still opens what a right-click opens. Pinako's menus
 *   listen for `contextmenu`; Chrome on Android sends that event on a long
 *   press by itself, and where a browser doesn't, this file sends it;
 * - the finger that opened something by holding does not also tap;
 * - holding never starts a drag, except where dragging is the point
 *   (`data-touch-drag`: reordering layers, placing items on a board).
 * None of it applies while the main pointer is a mouse.
 */

/** How long a finger holds still before it counts. Later than Android's own long press, which comes first. */
export const HOLD_MS = 600;
/** How far (px) a finger may wander while it holds. */
const SLOP = 10;

let pointer = 'mouse';

/** Whether the touch rules apply to what is happening now: a touch device, and not the mouse plugged into it. */
export const byFinger = () => isTouch() && pointer !== 'mouse';

/** The fields where a long press belongs to the browser: it selects text and offers Paste. */
const EDITABLE = 'input, textarea, select, [contenteditable]';
export const isEditable = (t: EventTarget | null) => !!(t as Element | null)?.closest?.(EDITABLE);

type Target = Pick<Window, 'addEventListener' | 'removeEventListener'>;

/** Starts watching; returns a function that stops. `touch` is for tests. */
export function watchLongPress(target: Target = window, touch: () => boolean = isTouch) {
  let press: { x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null;
  /** The finger that is down (or was last) has already done its long press. */
  let held = false;

  const cancel = () => {
    if (press) clearTimeout(press.timer);
    press = null;
  };
  const swallow = (e: Event) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  const onDown = (e: PointerEvent) => {
    cancel();
    // A second finger is a gesture, not a long press.
    if (!e.isPrimary) return;
    pointer = e.pointerType;
    held = false;
    if (!touch() || pointer === 'mouse' || isEditable(e.target)) return;
    const { clientX, clientY, target: el } = e;
    const timer = setTimeout(() => {
      press = null;
      el?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, clientX, clientY, button: 2 }));
    }, HOLD_MS);
    press = { x: clientX, y: clientY, timer };
  };
  const onMove = (e: PointerEvent) => {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP) cancel();
  };
  const onMenu = (e: Event) => {
    if (!touch() || pointer === 'mouse') return;
    cancel();
    if (held) swallow(e);
    held = true;
  };
  const onTap = (e: MouseEvent) => {
    // Clicks made by script or the keyboard have no count.
    if (held && e.isTrusted && e.detail > 0) swallow(e);
  };
  const onDrag = (e: Event) => {
    if (touch() && pointer !== 'mouse' && !(e.target as Element | null)?.closest?.('[data-touch-drag]')) swallow(e);
  };
  const onKey = () => {
    held = false;
  };

  const listeners: [string, (e: never) => void][] = [
    ['pointerdown', onDown],
    ['pointermove', onMove],
    ['pointerup', cancel],
    ['pointercancel', cancel],
    ['scroll', cancel],
    ['contextmenu', onMenu],
    ['mousedown', onTap],
    ['mouseup', onTap],
    ['click', onTap],
    ['dragstart', onDrag],
    ['keydown', onKey],
  ];
  const options = { capture: true, passive: false };
  for (const [type, l] of listeners) target.addEventListener(type, l as unknown as EventListener, options);
  return () => {
    cancel();
    for (const [type, l] of listeners) target.removeEventListener(type, l as unknown as EventListener, options);
  };
}
