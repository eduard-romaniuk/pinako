import { useEffect, useState } from 'react';
import { usePanelsHidden } from '@/lib/panels';
import { usePrefInspector } from '@/lib/prefs';
import { INSPECTOR, clampWidth, inspectorDocks, useInspectorWidth, useSidebarSpace, useWindowWidth } from '@/lib/shellLayout';

/**
 * Whether the inspector shows, and how: docked beside the page while the
 * page keeps enough room, otherwise over the page's right edge. The docked
 * choice is remembered per device; the overlay starts closed and closes
 * again when the window changes between the two. Tab (the side panels
 * switch) hides it too. I and the toolbar button toggle it.
 */
export function useInspector() {
  const [pref, setPref] = usePrefInspector();
  const [width, setWidth] = useInspectorWidth();
  const w = clampWidth(width, INSPECTOR);
  const docked = inspectorDocks(useWindowWidth(), useSidebarSpace(), w);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const panelsHidden = usePanelsHidden();
  useEffect(() => setOverlayOpen(false), [docked]);
  const shown = docked ? pref : overlayOpen;
  const set = (v: boolean) => (docked ? setPref(v) : setOverlayOpen(v));
  return {
    visible: shown && !panelsHidden,
    shown,
    /** False while it lays over the page. */
    docked,
    width: w,
    setWidth,
    toggle: () => set(!shown),
    close: () => set(false),
  };
}

export type InspectorState = ReturnType<typeof useInspector>;
