import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useIsTouch } from '@/lib/device';
import { useTouchView } from './useTouchView';
import s from './Viewer.module.css';

/** What shows in place of an image that has none, with the image's swipe to the previous and next item. */
export function SwipeArea({ canPrev, canNext, onNavigate, children }: { canPrev: boolean; canNext: boolean; onNavigate: (dir: 1 | -1) => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 1, h: 1 });
  const fingers = useTouchView({
    enabled: useIsTouch(),
    box,
    stage,
    view: () => ({ scale: 1, x: 0, y: 0 }),
    frame: { w: size.w, h: size.h, boxW: size.w, boxH: size.h },
    fit: 1,
    canPrev,
    canNext,
    commit: () => {},
    onLift: () => {},
    onNavigate,
  });
  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => setSize({ w: el.clientWidth || 1, h: el.clientHeight || 1 });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div
      ref={box}
      className={s.swipe}
      onPointerDownCapture={(e) => fingers.onDownCapture(e.nativeEvent)}
      onPointerDown={(e) => fingers.onDown(e.nativeEvent)}
      onPointerMove={(e) => fingers.onMove(e.nativeEvent)}
      onPointerUp={(e) => fingers.onUp(e.nativeEvent)}
      onPointerCancel={(e) => fingers.onUp(e.nativeEvent)}
      onContextMenuCapture={fingers.onMenu}
    >
      <div ref={stage} className={s.swipeStage}>
        {children}
      </div>
    </div>
  );
}
