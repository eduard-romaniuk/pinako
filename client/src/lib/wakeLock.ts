import { useEffect } from 'react';

/**
 * Keeps the screen on while `active`. The browser lets go whenever the page is
 * hidden, so it asks again when it comes back. Browsers only offer this over
 * HTTPS; elsewhere the screen turns off as usual.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let ended = false;
    const ask = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const got = await navigator.wakeLock.request('screen');
        if (ended) void got.release();
        else lock = got;
      } catch {
        // refused, e.g. on a low battery
      }
    };
    void ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      ended = true;
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, [active]);
}
