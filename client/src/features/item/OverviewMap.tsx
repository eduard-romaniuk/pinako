import { useRef } from 'react';
import { imageStyle, isQuarterTurn, type ViewTransform } from '@/features/viewer-tools/viewTransform';
import { mapSize, visibleSpan } from './zoom';
import s from './Viewer.module.css';

/**
 * The whole image, small, in the viewer's corner, with a box around the part
 * in view. Click or drag on it to move the view there.
 */
export function OverviewMap({
  src,
  width,
  height,
  transform,
  view,
  onMove,
}: {
  src: string;
  width: number;
  height: number;
  transform: ViewTransform;
  /** The viewer's scroll position, the image's shown size and the viewer's size. */
  view: { left: number; top: number; w: number; h: number; boxW: number; boxH: number };
  /** Centre the view on this point of the image (fractions 0–1). */
  onMove: (fx: number, fy: number) => void;
}) {
  const turned = isQuarterTurn(transform);
  const m = mapSize(turned ? height : width, turned ? width : height);
  const [x, w] = visibleSpan(view.left, view.w, view.boxW);
  const [y, h] = visibleSpan(view.top, view.h, view.boxH);
  const dragging = useRef(false);
  const style = imageStyle(transform);

  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onMove(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)));
  };

  return (
    <div
      className={s.map}
      style={{ width: m.w, height: m.h }}
      aria-hidden
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        e.preventDefault();
        e.stopPropagation();
        move(e);
      }}
      onPointerMove={(e) => dragging.current && move(e)}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
      onDoubleClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <img
        src={src}
        alt=""
        draggable={false}
        style={
          turned
            ? { ...style, width: m.h, height: m.w, position: 'absolute', left: '50%', top: '50%', transform: `translate(-50%, -50%) ${style.transform ?? ''}` }
            : { ...style, width: m.w, height: m.h }
        }
      />
      <span className={s.mapView} style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` }} />
    </div>
  );
}
