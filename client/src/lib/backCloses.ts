import { useEffect, useRef } from 'react';
import { useBlocker } from 'react-router';
import { isTouch } from './device';

/*
 * On the phone layout, Back closes what lies over the page (the menu, a full
 * screen panel) before it leaves the page. Two ways in, one stack:
 * - Android's Back button and gesture reach the page as a close request
 *   (CloseWatcher), even when there is no page to go back to;
 * - the browser's own Back button is a navigation, which `useBackGuard` stops.
 */

interface Layer {
  close: () => void;
}
const stack: Layer[] = [];

interface CloseWatcherLike {
  onclose: (() => void) | null;
  destroy: () => void;
}
declare global {
  interface Window {
    CloseWatcher?: new () => CloseWatcherLike;
  }
}

/** While `active`, Back calls `close` instead of leaving the page. The last one opened closes first. */
export function useBackCloses(active: boolean, close: () => void) {
  const ref = useRef(close);
  ref.current = close;
  useEffect(() => {
    if (!active) return;
    const layer: Layer = { close: () => ref.current() };
    stack.push(layer);
    // Not with a mouse: there the watcher would only double the Escape handlers.
    const watcher = isTouch() && window.CloseWatcher ? new window.CloseWatcher() : null;
    if (watcher) watcher.onclose = layer.close;
    return () => {
      stack.splice(stack.indexOf(layer), 1);
      watcher?.destroy();
    };
  }, [active]);
}

/** Turns the browser's Back into closing the top layer. Once per app: the router allows one blocker. */
export function useBackGuard() {
  const blocker = useBlocker(({ historyAction }) => historyAction === 'POP' && stack.length > 0);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    stack.at(-1)?.close();
    blocker.reset();
  }, [blocker]);
}
