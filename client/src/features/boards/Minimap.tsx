import { useEffect, useMemo, useRef } from 'react';
import { boundsOf, boundsOfAll, centreOn, minimapLayout } from './doc';
import s from './Minimap.module.css';
import type { BoardDoc, View } from './types';

export const MINIMAP_SIZE = { w: 200, h: 130 };

/** The whole board in a corner, with the visible area marked; click or drag to move there. */
export function Minimap({ doc, view, viewport, onView }: { doc: BoardDoc; view: View; viewport: { w: number; h: number }; onView: (view: View) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const content = useMemo(() => boundsOfAll(doc.elements), [doc.elements]);
  const visible = { x: -view.x / view.scale, y: -view.y / view.scale, w: viewport.w / view.scale, h: viewport.h / view.scale };
  const layout = minimapLayout(content, visible, MINIMAP_SIZE);
  const boxes = useMemo(() => doc.elements.map(boundsOf), [doc.elements]);

  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const ratio = window.devicePixelRatio || 1;
    c.width = MINIMAP_SIZE.w * ratio;
    c.height = MINIMAP_SIZE.h * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, MINIMAP_SIZE.w, MINIMAP_SIZE.h);
    const style = getComputedStyle(c);
    ctx.fillStyle = style.getPropertyValue('--minimap-item') || '#6c7080';
    for (const b of boxes) {
      ctx.fillRect((b.x - layout.origin.x) * layout.scale, (b.y - layout.origin.y) * layout.scale, Math.max(1.5, b.w * layout.scale), Math.max(1.5, b.h * layout.scale));
    }
  }, [boxes, layout.scale, layout.origin.x, layout.origin.y]);

  const moveTo = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const p = { x: layout.origin.x + (e.clientX - r.left) / layout.scale, y: layout.origin.y + (e.clientY - r.top) / layout.scale };
    onView(centreOn(view, p, viewport));
  };

  return (
    <div
      className={s.map}
      style={{ width: MINIMAP_SIZE.w, height: MINIMAP_SIZE.h }}
      role="img"
      aria-label="Board overview. Click or drag to move the view."
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        moveTo(e);
      }}
      onPointerMove={(e) => e.buttons === 1 && moveTo(e)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <canvas ref={canvas} className={s.canvas} />
      <div
        className={s.view}
        style={{
          left: (visible.x - layout.origin.x) * layout.scale,
          top: (visible.y - layout.origin.y) * layout.scale,
          width: visible.w * layout.scale,
          height: visible.h * layout.scale,
        }}
      />
    </div>
  );
}
