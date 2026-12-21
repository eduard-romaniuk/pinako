import { useEffect, useState } from 'react';
import { matches } from '@/lib/shortcuts';
import { IDENTITY, rotateBy, type ViewTransform } from './viewTransform';

const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

export interface ViewTools {
  transform: ViewTransform;
  toggleGrayscale: () => void;
  flipH: () => void;
  flipV: () => void;
  rotate: (dir: 1 | -1) => void;
  reset: () => void;
}

type Keyed = ViewTransform & { key: unknown };

/**
 * View-only tools for one image. Everything resets whenever `resetKey`
 * changes. Keys: G grayscale, H / V flip, R / Shift+R rotate, 0 reset.
 */
export function useViewTransform(resetKey: unknown, keysEnabled = true): ViewTools {
  const [state, setState] = useState<Keyed>({ ...IDENTITY, key: resetKey });
  const { key, ...transform }: Keyed = state.key === resetKey ? state : { ...IDENTITY, key: resetKey };

  const change = (f: (t: ViewTransform) => ViewTransform) => setState({ ...f(transform), key: resetKey });
  const tools: ViewTools = {
    transform,
    toggleGrayscale: () => change((t) => ({ ...t, grayscale: !t.grayscale })),
    flipH: () => change((t) => ({ ...t, flipH: !t.flipH })),
    flipV: () => change((t) => ({ ...t, flipV: !t.flipV })),
    rotate: (dir) => change((t) => rotateBy(t, dir)),
    reset: () => change(() => IDENTITY),
  };

  useEffect(() => {
    if (!keysEnabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      if (matches(e, 'item.grayscale')) tools.toggleGrayscale();
      else if (matches(e, 'item.flipH')) tools.flipH();
      else if (matches(e, 'item.flipV')) tools.flipV();
      else if (matches(e, 'item.rotate')) tools.rotate(1);
      else if (matches(e, 'item.rotateBack')) tools.rotate(-1);
      else if (matches(e, 'item.reset')) tools.reset();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return tools;
}
