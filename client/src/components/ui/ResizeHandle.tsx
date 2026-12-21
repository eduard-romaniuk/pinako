import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { clampWidth } from '@/lib/shellLayout';
import { cx } from './index';
import s from './ui.module.css';

const STEP = 16;

/**
 * A grip on a side panel's inner edge. Dragging it sets the panel's width,
 * double-clicking resets it, and with focus the arrow keys move it.
 * `edge` is the side of the panel it sits on: a left sidebar has it on its
 * right edge, the inspector on its left.
 */
export function ResizeHandle({
  label,
  edge,
  width,
  limits,
  onChange,
}: {
  label: string;
  edge: 'left' | 'right';
  width: number;
  limits: { min: number; max: number; initial: number };
  onChange: (width: number) => void;
}) {
  const start = useRef<{ x: number; w: number } | null>(null);
  // Dragging right widens a panel whose grip is on its right edge.
  const dir = edge === 'right' ? 1 : -1;
  const set = (w: number) => onChange(clampWidth(w, limits));

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, w: width };
    document.documentElement.dataset.resizing = '';
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    set(start.current.w + (e.clientX - start.current.x) * dir);
  };
  const end = () => {
    start.current = null;
    delete document.documentElement.dataset.resizing;
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? STEP * 4 : STEP;
    if (e.key === 'ArrowLeft') set(width - step * dir);
    else if (e.key === 'ArrowRight') set(width + step * dir);
    else if (e.key === 'Home') set(limits.min);
    else if (e.key === 'End') set(limits.max);
    else if (e.key === 'Enter') set(limits.initial);
    else return;
    e.preventDefault();
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={limits.min}
      aria-valuemax={limits.max}
      tabIndex={0}
      title="Double-click to reset"
      className={cx(s.resize, edge === 'right' ? s.resizeRight : s.resizeLeft)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onDoubleClick={() => set(limits.initial)}
      onKeyDown={onKeyDown}
    />
  );
}
