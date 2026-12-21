import { useSyncExternalStore } from 'react';

/** Whether the Go to dialog (Ctrl + J) is open. One per app. */
const listeners = new Set<() => void>();
let open = false;

function set(v: boolean) {
  if (v === open) return;
  open = v;
  listeners.forEach((l) => l());
}

export const openGoTo = () => set(true);
export const closeGoTo = () => set(false);
export const toggleGoTo = () => set(!open);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useGoToOpen = () => useSyncExternalStore(subscribe, () => open);
