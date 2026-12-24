import { forwardRef, type ReactNode, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { cx } from '@/components/ui';
import { imageStyle, isQuarterTurn, IDENTITY, type ViewTransform } from '@/features/viewer-tools/viewTransform';
import { useIsPhone, useIsTouch } from '@/lib/device';
import { byFinger } from '@/lib/longPress';
import { OverviewMap } from './OverviewMap';
import type { View } from './touchView';
import { useTouchView } from './useTouchView';
import { anchorScroll, centreScroll, clampZoom, fitScale, stepZoom, wheelFactor, wheelPixels, ZOOM_MAX, type FitMode, type WheelMode } from './zoom';
import s from './Viewer.module.css';

export interface ViewerHandle {
  toggleFullscreen: () => void;
  /** Zoom to a scale (1 = 100%) around the centre of the view. */
  zoomTo: (scale: number) => void;
  /** One − / + step around the centre of the view. */
  zoomStep: (dir: 1 | -1) => void;
  /** Back to the fit mode. */
  fit: () => void;
  /** Scroll so an element over the image (a note) is in view. */
  reveal: (el: Element) => void;
}

/** Wheel steps to the previous/next item come at most this often (ms). */
const NAV_EVERY = 250;

/**
 * The image in a box that fills the space under the top bar. The fit mode
 * picks the starting scale (never above the image's own size); zoom then
 * changes it freely, around the cursor for the wheel. When the image is
 * larger than the box, drag it to move around and a map in the corner shows
 * where you are. `transform` (grayscale, flips, rotation) only changes how
 * the image is shown; a quarter turn swaps its width and height. When the
 * image fits the box, dragging it drags the file out into other apps.
 * On touch screens fingers do it all: see useTouchView.
 * Zoom resets when `src` changes.
 */
export const Viewer = forwardRef<
  ViewerHandle,
  {
    src: string;
    width: number;
    height: number;
    fit: FitMode | 'full';
    alt: string;
    transform?: ViewTransform;
    wheel: WheelMode;
    /** The wheel or a swipe asks for the previous (-1) or next (1) item. */
    onNavigate?: (dir: 1 | -1) => void;
    /** Whether there is one, so a swipe at the end of the list springs back. */
    canPrev?: boolean;
    canNext?: boolean;
    /** The scale shown, and whether it is a zoom rather than the fit mode. */
    onScaleChange?: (scale: number, zoomed: boolean) => void;
    /** Dragging the image (when it fits, so dragging doesn't pan) drags it out. */
    onDragOut?: (e: React.DragEvent) => void;
    onContextMenu?: (e: React.MouseEvent) => void;
    /** Drawn over the image in its own box, so it zooms and turns with it (the notes). */
    overlay?: ReactNode;
    /** Drawn over the view, not the image (hints). */
    hud?: ReactNode;
  }
>(function Viewer({ src, width, height, fit, alt, transform = IDENTITY, wheel, onNavigate, canPrev = false, canNext = false, onScaleChange, onDragOut, onContextMenu, overlay, hud }, ref) {
  const frame = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const touch = useIsTouch();
  const phone = useIsPhone();
  const [isFull, setIsFull] = useState(false);
  const [panning, setPanning] = useState(false);
  const pan = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [scroll, setScroll] = useState({ left: 0, top: 0 });
  // The zoom belongs to one image: a new src starts at the fit mode again.
  const [zoomState, setZoomState] = useState<{ src: string; zoom: number | null }>({ src, zoom: null });
  const zoom = zoomState.src === src ? zoomState.zoom : null;
  const setZoom = (z: number | null) => setZoomState({ src, zoom: z });

  const turned = isQuarterTurn(transform);
  // The image's size as shown, after a quarter turn.
  const dw = turned ? height : width;
  const dh = turned ? width : height;
  const fitted = fitScale(isFull ? 'full' : fit, dw, dh, box.w, box.h);
  const scale = zoom ?? fitted;
  const iw = dw * scale;
  const ih = dh * scale;
  const canPan = iw > box.w + 1 || ih > box.h + 1;
  const dragOut = !canPan && !!onDragOut;

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const on = () => setIsFull(document.fullscreenElement === frame.current);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);

  useEffect(() => {
    onScaleChange?.(scale, zoom !== null);
  }, [scale, zoom, onScaleChange]);

  // Fingers move the stage; when they lift, the view they left is laid out:
  // the zoom as the image's size, the place as the scroll position.
  const [live, setLive] = useState<View | null>(null);
  const landing = useRef<View | null>(null);
  const land = () => {
    const v = landing.current;
    const el = scroller.current;
    if (!v || !el) return;
    landing.current = null;
    el.scrollTo(Math.max(0, -v.x), Math.max(0, -v.y));
    setScroll({ left: el.scrollLeft, top: el.scrollTop });
    setLive(null);
  };
  const fingers = useTouchView({
    enabled: touch,
    box: scroller,
    stage,
    view: () => {
      const el = scroller.current;
      return {
        scale,
        x: iw > box.w ? -(el?.scrollLeft ?? 0) : (box.w - iw) / 2,
        y: ih > box.h ? -(el?.scrollTop ?? 0) : (box.h - ih) / 2,
      };
    },
    frame: { w: dw, h: dh, boxW: box.w, boxH: box.h },
    fit: fitted,
    // Out to the whole image, whatever the fit mode.
    limits: { min: Math.min(fitted, fitScale('full', dw, dh, box.w, box.h)), max: ZOOM_MAX },
    canPrev,
    canNext,
    onLift: () => scroller.current?.scrollTo(0, 0),
    // Only the map follows along.
    onLive: canPan && !phone ? setLive : undefined,
    commit: (v) => {
      landing.current = v;
      flushSync(() => setZoom(Math.abs(v.scale / fitted - 1) < 0.005 ? null : v.scale));
      // The same size as before lays nothing out again.
      land();
    },
    onNavigate,
  });

  // A new image, fit mode or fullscreen starts at the top left.
  const shownSrc = useRef(src);
  useLayoutEffect(() => {
    scroller.current?.scrollTo(0, 0);
    setLive(null);
    if (shownSrc.current === src) fingers.reset();
    else fingers.changed();
    shownSrc.current = src;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, fit, isFull]);
  // The window turned or changed size.
  useLayoutEffect(() => {
    fingers.reset();
    setLive(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box.w, box.h]);

  // Keep the point under the cursor (or the centre) in place while zooming.
  const pending = useRef<{ ax: number; ay: number; w: number; h: number; left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    land();
    const p = pending.current;
    const el = scroller.current;
    if (!p || !el) return;
    pending.current = null;
    el.scrollLeft = anchorScroll(p.left, p.ax, p.w, iw, box.w);
    el.scrollTop = anchorScroll(p.top, p.ay, p.h, ih, box.h);
  }, [iw, ih, box.w, box.h]);

  const zoomAt = (next: number, ax = box.w / 2, ay = box.h / 2) => {
    const el = scroller.current;
    next = clampZoom(next);
    fingers.stop();
    if (!el || next === scale) return;
    pending.current = { ax, ay, w: iw, h: ih, left: el.scrollLeft, top: el.scrollTop };
    setZoom(next);
  };

  useImperativeHandle(ref, () => ({
    toggleFullscreen: () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else frame.current?.requestFullscreen?.();
    },
    zoomTo: (z) => zoomAt(z),
    zoomStep: (dir) => zoomAt(stepZoom(scale, dir)),
    fit: () => {
      fingers.stop();
      setZoom(null);
      scroller.current?.scrollTo(0, 0);
    },
    reveal: (el) => {
      const sc = scroller.current;
      if (!sc) return;
      const a = el.getBoundingClientRect();
      const b = sc.getBoundingClientRect();
      if (a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom) return;
      sc.scrollLeft += a.left + a.width / 2 - (b.left + b.width / 2);
      sc.scrollTop += a.top + a.height / 2 - (b.top + b.height / 2);
    },
  }));

  // The wheel: Ctrl + wheel always zooms; otherwise the setting decides.
  const onWheel = useRef<(e: WheelEvent) => void>(() => {});
  const lastNav = useRef(0);
  onWheel.current = (e) => {
    const el = scroller.current!;
    const dy = wheelPixels(e.deltaY, e.deltaMode);
    const dx = wheelPixels(e.deltaX, e.deltaMode);
    e.preventDefault();
    if (e.ctrlKey || e.metaKey || wheel === 'zoom') {
      if (!dy) return;
      const r = el.getBoundingClientRect();
      zoomAt(scale * wheelFactor(dy), e.clientX - r.left, e.clientY - r.top);
    } else if (wheel === 'navigate') {
      if (!dy || e.timeStamp - lastNav.current < NAV_EVERY) return;
      lastNav.current = e.timeStamp;
      onNavigate?.(dy > 0 ? 1 : -1);
    } else if (e.shiftKey && !dx) {
      el.scrollLeft += dy;
    } else {
      el.scrollLeft += dx;
      el.scrollTop += dy;
    }
  };
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const on = (e: WheelEvent) => onWheel.current(e);
    el.addEventListener('wheel', on, { passive: false });
    return () => el.removeEventListener('wheel', on);
  }, []);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canPan || e.button !== 0 || e.pointerType !== 'mouse') return;
    const el = scroller.current!;
    pan.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
    el.setPointerCapture(e.pointerId);
    setPanning(true);
    e.preventDefault();
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = pan.current;
    if (!p) return;
    scroller.current!.scrollLeft = p.left - (e.clientX - p.x);
    scroller.current!.scrollTop = p.top - (e.clientY - p.y);
  };
  const endPan = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pan.current) return;
    pan.current = null;
    setPanning(false);
    if (scroller.current?.hasPointerCapture(e.pointerId)) scroller.current.releasePointerCapture(e.pointerId);
  };

  const style = imageStyle(transform);
  return (
    <div ref={frame} className={cx(s.frame, isFull && s.full)} onDoubleClick={() => isFull && !byFinger() && document.exitFullscreen()}>
      <div
        ref={scroller}
        className={cx(s.scroller, canPan && s.pannable, panning && s.panning)}
        onScroll={(e) => !fingers.moving() && setScroll({ left: e.currentTarget.scrollLeft, top: e.currentTarget.scrollTop })}
        onPointerDownCapture={(e) => fingers.onDownCapture(e.nativeEvent)}
        onPointerDown={(e) => {
          onPointerDown(e);
          fingers.onDown(e.nativeEvent);
        }}
        onPointerMove={(e) => {
          onPointerMove(e);
          fingers.onMove(e.nativeEvent);
        }}
        onPointerUp={(e) => {
          endPan(e);
          fingers.onUp(e.nativeEvent);
        }}
        onPointerCancel={(e) => {
          endPan(e);
          fingers.onUp(e.nativeEvent);
        }}
        onContextMenuCapture={fingers.onMenu}
        onDragStart={dragOut ? onDragOut : undefined}
        onContextMenu={onContextMenu}
      >
        <div ref={stage} className={s.stage} style={{ width: Math.max(box.w, iw), height: Math.max(box.h, ih) }}>
          {/* The picture box carries the flips and rotation, so the overlay turns with the image. */}
          {turned ? (
            <div className={s.turned} style={{ width: iw, height: ih }}>
              <div className={s.pic} style={{ width: width * scale, height: height * scale, transform: `translate(-50%, -50%) ${style.transform ?? ''}` }}>
                <img key={touch ? src : undefined} src={src} alt={alt} draggable={dragOut} style={{ filter: style.filter }} />
                {overlay}
              </div>
            </div>
          ) : (
            <div className={s.pic} style={{ width: iw, height: ih, transform: style.transform }}>
              <img key={touch ? src : undefined} src={src} alt={alt} draggable={dragOut} style={{ filter: style.filter }} />
              {overlay}
            </div>
          )}
        </div>
      </div>
      {hud}
      {canPan && !phone && box.w > 0 && (
        <OverviewMap
          src={src}
          width={width}
          height={height}
          transform={transform}
          view={
            live
              ? { left: Math.max(0, -live.x), top: Math.max(0, -live.y), w: dw * live.scale, h: dh * live.scale, boxW: box.w, boxH: box.h }
              : { left: scroll.left, top: scroll.top, w: iw, h: ih, boxW: box.w, boxH: box.h }
          }
          onMove={(fx, fy) => {
            const el = scroller.current;
            if (!el) return;
            el.scrollLeft = centreScroll(fx, iw, box.w);
            el.scrollTop = centreScroll(fy, ih, box.h);
          }}
        />
      )}
    </div>
  );
});
