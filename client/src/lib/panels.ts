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

export const panelsHidden = () => hidden;
export const togglePanels = () => setPanelsHidden(!hidden);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const usePanelsHidden = () =>
  useSyncExternalStore(subscribe, panelsHidden);

/** True when a key press should toggle the panels (Tab unless the user picked another key) instead of moving focus. */
export function togglesPanels(e: KeyLike, typing: boolean, dialogOpen: boolean) {
  return matches(e, "anywhere.panels") && !typing && !dialogOpen;
}
