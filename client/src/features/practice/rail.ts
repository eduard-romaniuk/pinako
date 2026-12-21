import { useEffect, useState } from 'react';
import { useDevicePref } from '@/lib/devicePref';
import { matches, type KeyLike } from '@/lib/shortcuts';

/** How long the key hint stays before it fades. */
export const HINT_MS = 4000;

/** Tab alone (or the user's key) hides or shows the session's rail; Shift + Tab still moves focus. */
export const togglesRail = (e: KeyLike) => matches(e, 'practice.rail');

/** Whether the session's rail is hidden, remembered per browser. Shown at first. */
export const useRailHidden = () => useDevicePref<boolean>('practice.railHidden', false);

/**
 * Whether the key hint shows: for HINT_MS after the session starts, and
 * again for HINT_MS each time `text` (what the hint says) changes.
 */
export function useFadingHint(text: string) {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    setShown(true);
    const id = window.setTimeout(() => setShown(false), HINT_MS);
    return () => window.clearTimeout(id);
  }, [text]);
  return shown;
}
