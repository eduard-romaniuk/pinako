import { isPhone, onPhoneChange } from "@/lib/device";
import { matches, type KeyLike } from "@/lib/shortcuts";
import { useSyncExternalStore } from "react";

/** Whether Tab has hidden the side panels (sidebar, item details). Per browser. */
const KEY = "pinako.panelsHidden";
const listeners = new Set<() => void>();

const read = () => {
  try {
    return localStorage.getItem(KEY) === "true";
  } catch {
    return false;
  }
};
let hidden = read();

export function setPanelsHidden(v: boolean) {
  if (v === hidden) return;
  hidden = v;
  try {
    localStorage.setItem(KEY, String(v));
  } catch {
    // Storage off: the choice lasts until reload.
  }
  listeners.forEach((l) => l());
}

/** Never on the phone layout, where the panels open over the page instead. */
export const panelsHidden = () => hidden && !isPhone();
export const togglePanels = () => setPanelsHidden(!hidden);

const subscribe = (l: () => void) => {
  listeners.add(l);
  const off = onPhoneChange(l);
  return () => {
    listeners.delete(l);
    off();
  };
};

export const usePanelsHidden = () =>
  useSyncExternalStore(subscribe, panelsHidden);

/** True when a key press should toggle the panels (Tab unless the user picked another key) instead of moving focus. */
export function togglesPanels(e: KeyLike, typing: boolean, dialogOpen: boolean) {
  return matches(e, "anywhere.panels") && !typing && !dialogOpen;
}
