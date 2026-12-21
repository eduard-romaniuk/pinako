import { useState } from 'react';
import type { BoardElement, View } from './types';
import s from './BoardEditor.module.css';

/**
 * A small field over a frame's or palette's name, to rename it on the board.
 * `onDone` gets the trimmed name (maybe empty), or null when cancelled.
 * `offset`: where the field sits, in screen px from the element's top edge (above it by default).
 */
export function FrameNameEditor({ el, view, onDone, offset = -30, label = 'Frame name' }: { el: BoardElement; view: View; onDone: (name: string | null) => void; offset?: number; label?: string }) {
  const [value, setValue] = useState(el.name ?? '');
  const left = el.x * view.scale + view.x;
  const top = el.y * view.scale + view.y + offset;
  return (
    <input
      className={s.frameName}
      style={{ left, top, width: Math.min(360, Math.max(140, el.w * view.scale)) }}
      autoFocus
      value={value}
      maxLength={128}
      aria-label={label}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.target.value)}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') onDone(value.trim());
        else if (e.key === 'Escape') onDone(null);
      }}
      onBlur={() => onDone(value.trim())}
    />
  );
}
