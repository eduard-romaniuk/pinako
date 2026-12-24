import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { doubleTapScale, panView, pinchView, restRange, restView, scaleView, SLOP, swipeStep, type Frame, type Pinch, type View } from './touchView';

/** Two taps this close together (ms, px) are a double tap. */
const TAP_EVERY = 300;
const TAP_NEAR = 40;
/** How long (ms) the image takes to settle, and to slide in or out on a swipe. */
const SETTLE = 200;
const SLIDE = 160;
/** How long (ms) it glides on after a flick. */
const GLIDE = 600;
/** After a swipe the next item normally replaces the image; if it hasn't by then, this one comes back. */
const GIVE_UP = 1500;

export interface TouchViewOptions {
  /** Follows fingers and pens at all (a touch device). A mouse never comes here. */
  enabled: boolean;
  /** The box the image shows in, and the element in it that moves. */
  box: RefObject<HTMLElement | null>;
  stage: RefObject<HTMLElement | null>;
  /** The view laid out now, and what it lies in. */
  view: () => View;
  frame: Frame;
  /** The scale of the fit; without `limits` the image only swipes. */
  fit: number;
  limits?: { min: number; max: number };
  canPrev: boolean;
  canNext: boolean;
  /** Lay the image out at this view. The stage's transform is cleared right after. */
  commit: (view: View) => void;
  /** The gesture starts moving the stage itself, so the box must not scroll it too. */
  onLift: () => void;
  /** The view while a gesture moves the image. */
  onLive?: (view: View) => void;
  onNavigate?: (dir: 1 | -1) => void;
}

type Mode =
  /** One finger is down and hasn't moved: a tap, so far. */
  | 'tap'
  | 'pan'
  | 'swipe'
  | 'pinch'
  /** Whatever the fingers do until all are up means nothing. */
  | 'none';

/**
 * Moving an image with the fingers: pinch to zoom, one finger to move a
 * zoomed image, a double tap between the fit and 100%, and a sideways swipe
 * at the fit for the next or previous item. While fingers are down only a
 * CSS transform on the stage changes, so it stays smooth and everything drawn
 * over the image stays on it; the result is laid out when they lift.
 */
export function useTouchView(options: TouchViewOptions) {
  const opt = useRef(options);
  opt.current = options;

  const api = useMemo(() => {
    const fingers = new Map<number, { x: number; y: number }>();
    let mode: Mode = 'none';
    /** The view the transform shows, while it differs from the layout. */
    let live: View | null = null;
    let laid: View = { scale: 1, x: 0, y: 0 };
    let start: View = laid;
    let from = { x: 0, y: 0 };
    /** Where the two fingers landed, and where they are. */
    let pinch: Pinch = { x: 0, y: 0, d: 1 };
    let held = pinch;
    let trail: { x: number; y: number; t: number }[] = [];
    let lastTap: { x: number; y: number; t: number } | null = null;
    let frameId = 0;
    /** The direction the image left in, until the next one takes its place. */
    let leaving: 0 | 1 | -1 = 0;
    let giveUp: ReturnType<typeof setTimeout> | undefined;

    const show = (v: View) => {
      const { stage, onLift, onLive, frame } = opt.current;
      const el = stage.current;
      if (!el) return;
      if (!live) {
        laid = opt.current.view();
        onLift();
        el.style.transformOrigin = '0 0';
        el.style.willChange = 'transform';
      }
      live = v;
      // In the layout an image smaller than the box is centred; a larger one starts at its corner.
      const k = v.scale / laid.scale;
      const ox = Math.max(0, restRange(frame.w * laid.scale, frame.boxW)[0]);
      const oy = Math.max(0, restRange(frame.h * laid.scale, frame.boxH)[0]);
      el.style.transform = `translate(${v.x - ox * k}px, ${v.y - oy * k}px) scale(${k})`;
      onLive?.(v);
    };
    const drop = () => {
      cancelAnimationFrame(frameId);
      clearTimeout(giveUp);
      frameId = 0;
      leaving = 0;
      live = null;
      const el = opt.current.stage.current;
      if (el) el.style.transform = el.style.transformOrigin = el.style.willChange = '';
    };
    const land = (v: View) => {
      drop();
      opt.current.commit(v);
    };
    const now = () => live ?? opt.current.view();

    /** Moves to a view and then calls `done`, by default laying it out there. */
    const animate = (to: View, ms: number, done: () => void = () => land(to)) => {
      cancelAnimationFrame(frameId);
      const a = now();
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) ms = 0;
      if (Math.abs(a.x - to.x) + Math.abs(a.y - to.y) < 0.5 && Math.abs(a.scale / to.scale - 1) < 0.001) ms = 0;
      if (ms === 0) return done();
      const t0 = performance.now();
      const step = (t: number) => {
        const p = Math.min(1, Math.max(0, (t - t0) / ms));
        const e = 1 - (1 - p) ** 3;
        show({ scale: a.scale + (to.scale - a.scale) * e, x: a.x + (to.x - a.x) * e, y: a.y + (to.y - a.y) * e });
        if (p < 1) frameId = requestAnimationFrame(step);
        else {
          frameId = 0;
          done();
        }
      };
      frameId = requestAnimationFrame(step);
    };

    /** To the nearest view the image can rest at, zoomed around (ax, ay). */
    const settle = (ax?: number, ay?: number) => {
      if (!live) return;
      const { frame, limits } = opt.current;
      const v = live;
      const scale = limits ? Math.min(limits.max, Math.max(limits.min, v.scale)) : v.scale;
      animate(restView(scaleView(v, scale, ax ?? frame.boxW / 2, ay ?? frame.boxH / 2), frame), SETTLE);
    };

    const place = (e: PointerEvent) => {
      const r = opt.current.box.current!.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const twoFingers = (): Pinch => {
      const [a, b] = [...fingers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
    };
    /** Follow the one finger that is down from here. */
    const follow = (p: { x: number; y: number }, t: number) => {
      start = now();
      from = p;
      trail = [{ ...p, t }];
    };
    /** px/ms over the last moments. */
    const speed = (t: number) => {
      const recent = trail.filter((p) => t - p.t < 100);
      const a = recent[0];
      const b = recent.at(-1);
      if (!a || !b || b.t - a.t < 8) return { x: 0, y: 0 };
      return { x: (b.x - a.x) / (b.t - a.t), y: (b.y - a.y) / (b.t - a.t) };
    };
    /** At the fit, with nothing to see to the sides, a sideways drag is a swipe. */
    const swipes = (v: View) => {
      const { frame, fit, onNavigate } = opt.current;
      const whole = Math.min(frame.boxW / frame.w, frame.boxH / frame.h);
      return !!onNavigate && frame.w * v.scale <= frame.boxW + 1 && v.scale <= Math.max(fit, whole) * 1.01;
    };

    const relevant = (e: PointerEvent) => opt.current.enabled && e.pointerType !== 'mouse';

    /** Every finger, before what lies over the image (a note) can take it. */
    const onDownCapture = (e: PointerEvent) => {
      if (!relevant(e)) return;
      if (e.isPrimary) {
        // The first finger: whatever was still counted got lost.
        fingers.clear();
        mode = 'none';
      }
      fingers.set(e.pointerId, place(e));
      if (leaving) return;
      cancelAnimationFrame(frameId);
      frameId = 0;
      if (fingers.size !== 2 || !opt.current.limits) return;
      start = now();
      pinch = held = twoFingers();
      lastTap = null;
      mode = 'pinch';
    };
    /** The first finger, if it is still free. */
    const onDown = (e: PointerEvent) => {
      if (!relevant(e) || fingers.size !== 1 || leaving) return;
      mode = 'tap';
      follow(place(e), e.timeStamp);
    };
    const onMove = (e: PointerEvent) => {
      if (!fingers.has(e.pointerId)) return;
      const p = place(e);
      fingers.set(e.pointerId, p);
      const { frame, limits, canPrev, canNext } = opt.current;
      if (mode === 'pinch') {
        if (fingers.size < 2 || !limits) return;
        held = twoFingers();
        show(pinchView(start, pinch, held, limits.min, limits.max));
        return;
      }
      if (mode === 'none' || fingers.size !== 1) return;
      trail.push({ ...p, t: e.timeStamp });
      if (trail.length > 20) trail.shift();
      let dx = p.x - from.x;
      const dy = p.y - from.y;
      if (mode === 'tap') {
        if (Math.hypot(dx, dy) < SLOP) return;
        lastTap = null;
        mode = swipes(start) && Math.abs(dx) > Math.abs(dy) ? 'swipe' : 'pan';
        // From here, so the image doesn't jump by the slop.
        from = p;
        return;
      }
      if (mode === 'pan') {
        const v = panView(start, dx, dy, frame);
        if (live || v.x !== start.x || v.y !== start.y) show(v);
      } else {
        // At the end of the list it only gives a little.
        if (dx > 0 ? !canPrev : !canNext) dx *= 0.25;
        show({ ...start, x: start.x + dx });
      }
    };
    const onUp = (e: PointerEvent) => {
      if (!fingers.delete(e.pointerId)) return;
      const { frame, limits, fit, canPrev, canNext, onNavigate } = opt.current;
      const p = place(e);
      if (leaving) return;
      if (mode === 'pinch') {
        const rest = [...fingers.values()][0];
        if (fingers.size === 1 && rest && live && limits && live.scale >= limits.min && live.scale <= limits.max && !swipes(live)) {
          // The finger that stays moves the image on.
          follow(rest, e.timeStamp);
          mode = 'pan';
        } else if (fingers.size < 2) {
          mode = 'none';
          settle(held.x, held.y);
        }
        return;
      }
      if (fingers.size) return;
      const did = mode;
      mode = 'none';
      if (e.type === 'pointercancel' || did === 'none') return settle();
      const v = speed(e.timeStamp);
      if (did === 'pan') {
        if (!live) return;
        const fast = Math.hypot(v.x, v.y) > 0.15;
        // The glide starts at the finger's speed: an ease-out covers speed × time / 3.
        if (fast) animate(restView({ ...live, x: live.x + (v.x * GLIDE) / 3, y: live.y + (v.y * GLIDE) / 3 }, frame), GLIDE);
        else settle();
      } else if (did === 'swipe') {
        const dir = swipeStep(p.x - from.x, v.x, frame.boxW, canPrev, canNext);
        if (!dir || !live) return settle();
        leaving = dir;
        const out = dir > 0 ? -frame.w * live.scale - 1 : frame.boxW + 1;
        animate({ ...live, x: out }, SLIDE, () => {
          giveUp = setTimeout(reset, GIVE_UP);
          onNavigate?.(dir);
        });
      } else {
        const near = lastTap && e.timeStamp - lastTap.t < TAP_EVERY && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < TAP_NEAR;
        if (near && limits) {
          lastTap = null;
          const at = now();
          animate(restView(scaleView(at, doubleTapScale(at.scale, fit), p.x, p.y), frame), SETTLE);
        } else {
          lastTap = { ...p, t: e.timeStamp };
          // It stopped a glide.
          settle();
        }
      }
    };
    /** A long press opened the menu: the finger is done. */
    const onMenu = () => {
      if (!fingers.size) return;
      mode = 'none';
      lastTap = null;
      settle();
    };

    /** Forget any gesture: the layout changed under it. */
    const reset = () => {
      mode = 'none';
      if (live) drop();
    };
    /** Another image took this one's place: after a swipe it slides in from the other side. */
    const changed = () => {
      const dir = leaving;
      reset();
      lastTap = null;
      if (!dir) return;
      const { frame } = opt.current;
      const to = opt.current.view();
      show({ ...to, x: dir > 0 ? frame.boxW : -frame.w * to.scale });
      animate(to, SLIDE);
    };
    /** Finish what still moves, right away: a button or key is about to change the view. */
    const stop = () => {
      if (live && !leaving) land(restView(live, opt.current.frame));
    };
    return { onDownCapture, onDown, onMove, onUp, onMenu, reset, changed, stop, moving: () => live !== null };
  }, []);

  useEffect(() => api.reset, [api]);

  return api;
}
