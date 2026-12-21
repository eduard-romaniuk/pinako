import { useCallback, useEffect, useState } from 'react';

const EVENT = 'pinako:stored-state';

function read<T>(full: string, initial: T): T {
  try {
    const raw = localStorage.getItem(full);
    return raw === null ? initial : (JSON.parse(raw) as T);
  } catch {
    return initial;
  }
}

/**
 * useState for a preference kept in this browser only, under
 * `pinako.<key>`: things that depend on the screen or the connection (tile
 * size, sidebar shown, ...). Every hook on the same key stays in step, in
 * this tab and in others. Preferences that follow the account use
 * `useAccountPref` (lib/accountPrefs.ts).
 */
export function useDevicePref<T>(key: string, initial: T): [T, (v: T | ((prev: T) => T)) => void] {
  const full = 'pinako.' + key;
  const [value, setValue] = useState<T>(() => read(full, initial));
  useEffect(() => {
    const sync = (e: Event) => {
      const changed = e instanceof StorageEvent ? e.key : (e as CustomEvent<string>).detail;
      if (changed === full) setValue(read(full, initial));
    };
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [full]);
  const set = useCallback(
    (v: T | ((prev: T) => T)) => {
      const next = typeof v === 'function' ? (v as (p: T) => T)(read(full, initial)) : v;
      localStorage.setItem(full, JSON.stringify(next));
      setValue(next);
      window.dispatchEvent(new CustomEvent(EVENT, { detail: full }));
    },
    [full],
  );
  return [value, set];
}
