import { useEffect, useSyncExternalStore } from 'react';
import type { ShortcutContext } from './actions';

/**
 * Which page or dialog the keys belong to right now. Pages and dialogs push
 * their context while they are shown; the last one pushed wins, so a dialog
 * over a page (Go to, the lightbox) takes over until it closes.
 */
let stack: { token: number; context: ShortcutContext }[] = [];
let next = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function pushShortcutContext(context: ShortcutContext): () => void {
  const token = ++next;
  stack = [...stack, { token, context }];
  emit();
  return () => {
    stack = stack.filter((e) => e.token !== token);
    emit();
  };
}

export const currentShortcutContext = (): ShortcutContext => stack[stack.length - 1]?.context ?? 'anywhere';

export function useCurrentShortcutContext(): ShortcutContext {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    currentShortcutContext,
  );
}

/** Make `context` the current one while the calling component is shown (and `active`). */
export function useShortcutContext(context: ShortcutContext, active = true) {
  useEffect(() => (active ? pushShortcutContext(context) : undefined), [context, active]);
}
