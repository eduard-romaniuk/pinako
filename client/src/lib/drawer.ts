import { useSyncExternalStore } from 'react';

/** Whether the phone layout's menu (the sidebar as a drawer) is open. One per app. */
const listeners = new Set<() => void>();
let open = false;

export function setDrawerOpen(v: boolean) {
  if (v === open) return;
  open = v;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useDrawerOpen = () => useSyncExternalStore(subscribe, () => open);
