import { useEffect, useRef, type RefObject } from 'react';
import { SLOP, type Pinch } from '@/features/item/touchView';
import { pinchBoard } from './doc';
import type { Point, View } from './types';

/** A pan glides on for this long (ms, the time constant of its slowing down). */
const GLIDE = 200;
/** Below this speed (px/ms) it stops, or doesn't start. */
const SLOW = 0.02;
const FLICK = 0.15;

export interface BoardTouchOptions {
  /** Follows fingers and pens at all (a touch device). A mouse never comes here. */
  enabled: boolean;
  view: View;
  onView: (view: View) => void;
  /** One finger moves the board; otherwise it is left to the current tool. */
  pan: boolean;
  /** A finger starts to use the tool; it hasn't done anything yet. */
  onStart: () => void;
  /** Take back what the finger has begun: a second one landed, or it opened a menu. */
  onCancel: (why: 'pinch' | 'menu') => void;
  /** Whether holding a finger still opens a menu now. */
  holds: () => boolean;
  /** One finger came and went without moving. */
  onTap: (at: Point, e: PointerEvent) => void;
}

type Mode =
  /** One finger uses the tool. */
  | 'tool'
  | 'pan'
  | 'pinch'
  /** Whatever the fingers do until all are up means nothing. */
  | 'none';

/**
 * Fingers on a board: two zoom and move it, one pans or uses the current
 * tool. It listens before Konva and the tools do, so they never see a second
 * finger. While a pen draws, the hand resting on the screen is ignored.
 */
export function useBoardTouch(host: RefObject<HTMLElement | null>, options: BoardTouchOptions) {
  const opt = useRef(options);
  opt.current = options;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const fingers = new Map<number, Point>();
    let pen: number | null = null;
    let mode: Mode = 'none';
    /** Whether the finger that just landed is the tool's; its touch event comes right after. */
    let passed = false;
    let from: Point = { x: 0, y: 0 };
    let moved = false;
    let start: View = { x: 0, y: 0, scale: 1 };
    let pinch: Pinch = { x: 0, y: 0, d: 1 };
    let trail: { x: number; y: number; t: number }[] = [];
    let glide = 0;

    const at = (e: PointerEvent): Point => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const twoFingers = (): Pinch => {
      const [a, b] = [...fingers.values()] as [Point, Point];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
    };
    const relevant = (e: PointerEvent) => opt.current.enabled && e.pointerType !== 'mouse';
    const stopGlide = () => {
      cancelAnimationFrame(glide);
      glide = 0;
    };
    /** Follow the one finger that is down from here. */
    const follow = (p: Point, t: number) => {
      start = opt.current.view;
      from = p;
      trail = [{ ...p, t }];
    };
    const startGlide = (t: number) => {
      const recent = trail.filter((p) => t - p.t < 100);
      const a = recent[0];
      const b = recent.at(-1);
      if (!a || !b || b.t - a.t < 8) return;
      let vx = (b.x - a.x) / (b.t - a.t);
      let vy = (b.y - a.y) / (b.t - a.t);
      if (Math.hypot(vx, vy) < FLICK || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      let last = performance.now();
      const step = (now: number) => {
        const dt = Math.max(0, now - last);
        last = now;
        const v = opt.current.view;
        opt.current.onView({ ...v, x: v.x + vx * dt, y: v.y + vy * dt });
        const slower = Math.exp(-dt / GLIDE);
        vx *= slower;
        vy *= slower;
        glide = Math.hypot(vx, vy) > SLOW ? requestAnimationFrame(step) : 0;
      };
      glide = requestAnimationFrame(step);
    };

    const onDown = (e: PointerEvent) => {
      if (!relevant(e)) return;
      stopGlide();
      passed = false;
      if (e.pointerType === 'pen') {
        // The pen goes first: a hand that landed before it did nothing.
        if (fingers.size && mode === 'tool') opt.current.onCancel('pinch');
        fingers.clear();
        pen = e.pointerId;
      } else if (pen !== null) {
        e.stopPropagation();
        return;
      } else if (e.isPrimary) fingers.clear(); // whatever was still counted got lost
      const p = at(e);
      fingers.set(e.pointerId, p);
      if (fingers.size === 1) {
        // Typing in a field on the board ends, as a click would end it.
        const field = document.activeElement;
        if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) field.blur();
        moved = false;
        follow(p, e.timeStamp);
        mode = opt.current.pan ? 'pan' : 'tool';
        passed = mode === 'tool';
        if (passed) opt.current.onStart();
      } else if (fingers.size === 2) {
        if (mode === 'tool') opt.current.onCancel('pinch');
        start = opt.current.view;
        pinch = twoFingers();
        mode = 'pinch';
      }
      if (!passed) e.stopPropagation();
    };

    const onMove = (e: PointerEvent) => {
      if (!relevant(e)) return;
      if (!fingers.has(e.pointerId)) return e.stopPropagation();
      const p = at(e);
      fingers.set(e.pointerId, p);
      if (mode === 'pinch') {
        if (fingers.size >= 2) opt.current.onView(pinchBoard(start, pinch, twoFingers()));
      } else if (!moved) {
        if (Math.hypot(p.x - from.x, p.y - from.y) < SLOP) return;
        moved = true;
        // From here, so the board doesn't jump by the slop.
        if (mode === 'pan') from = p;
      } else if (mode === 'pan') {
        trail.push({ ...p, t: e.timeStamp });
        if (trail.length > 20) trail.shift();
        opt.current.onView({ ...start, x: start.x + p.x - from.x, y: start.y + p.y - from.y });
      }
    };

    const onUp = (e: PointerEvent) => {
      if (e.pointerId === pen) pen = null;
      if (!fingers.delete(e.pointerId)) return;
      const lifted = e.type === 'pointerup';
      if (mode === 'pinch') {
        const rest = [...fingers.values()][0];
        if (fingers.size >= 2) {
          // One of three: the other two go on from where they are.
          start = opt.current.view;
          pinch = twoFingers();
        } else if (rest && opt.current.pan) {
          // The finger that stays moves the board on.
          follow(rest, e.timeStamp);
          moved = true;
          mode = 'pan';
        } else mode = 'none';
        return;
      }
      if (fingers.size) return;
      const did = mode;
      mode = 'none';
      if (!lifted || did === 'none') return;
      if (!moved) opt.current.onTap(at(e), e);
      else if (did === 'pan') startGlide(e.timeStamp);
    };

    /** A long press opens the menu: the finger is done. */
    const onMenu = () => {
      if (!fingers.size || mode === 'pinch' || !opt.current.holds()) return;
      if (mode === 'tool') opt.current.onCancel('menu');
      mode = 'none';
    };

    // Konva drags by touch events. Prevented, they also bring no mouse events after a tap.
    const onTouchStart = (e: TouchEvent) => {
      if (!opt.current.enabled) return;
      if (e.cancelable) e.preventDefault();
      if (!passed) e.stopPropagation();
      passed = false;
    };

    const capture = { capture: true };
    el.addEventListener('pointerdown', onDown, capture);
    el.addEventListener('pointermove', onMove, capture);
    el.addEventListener('pointerup', onUp, capture);
    el.addEventListener('pointercancel', onUp, capture);
    el.addEventListener('contextmenu', onMenu, capture);
    el.addEventListener('touchstart', onTouchStart, { capture: true, passive: false });
    return () => {
      stopGlide();
      el.removeEventListener('pointerdown', onDown, capture);
      el.removeEventListener('pointermove', onMove, capture);
      el.removeEventListener('pointerup', onUp, capture);
      el.removeEventListener('pointercancel', onUp, capture);
      el.removeEventListener('contextmenu', onMenu, capture);
      el.removeEventListener('touchstart', onTouchStart, capture);
    };
  }, [host]);
}
