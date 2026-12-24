import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { useIsPhone } from './device';
import { useDevicePref } from './devicePref';
import { usePanelsHidden } from './panels';

/*
 * The app shell's side panels: the sidebar (full or a rail of icons) and the
 * inspector, both drag-resizable. Widths and open states are per device.
 */

export const SIDEBAR = { min: 200, max: 360, initial: 240 } as const;
export const INSPECTOR = { min: 260, max: 480, initial: 320 } as const;
/** The Filters panel, which takes the inspector's place while open. */
export const FILTERS = { min: 320, max: 520, initial: 380 } as const;
/** The collapsed sidebar: a column of icons. */
export const RAIL_W = 52;
/** The inspector sits beside the page while the page keeps this much room; otherwise it opens over it. */
export const MIN_PAGE_W = 640;
/** Below this window width the sidebar starts as the rail. */
export const NARROW_SIDEBAR = 1000;

export const clampWidth = (w: number, { min, max }: { min: number; max: number }) => Math.round(Math.min(max, Math.max(min, w)));

/** Pages that are about one thing (an image, a board) start with the sidebar collapsed. */
export const isFocusPage = (path: string) => /^\/(item|board)\//.test(path);

/**
 * Whether the inspector fits beside the page: the window minus the sidebar
 * (or rail) and the inspector leaves the page at least MIN_PAGE_W.
 */
export const inspectorDocks = (windowW: number, sidebarW: number, inspectorW: number) => windowW - sidebarW - inspectorW >= MIN_PAGE_W;

/** Whether a side panel `panelW` wide sits beside the page now. On a phone it always opens over it. */
export function usePanelDocks(panelW: number) {
  const fits = inspectorDocks(useWindowWidth(), useSidebarSpace(), panelW);
  return !useIsPhone() && fits;
}

export function useWindowWidth() {
  const [w, setW] = useState(() => window.innerWidth);
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return w;
}

export const useSidebarWidth = () => useDevicePref<number>('pref.sidebarWidth', SIDEBAR.initial);
export const useInspectorWidth = () => useDevicePref<number>('pref.inspectorWidth', INSPECTOR.initial);
export const useFiltersWidth = () => useDevicePref<number>('pref.filtersWidth', FILTERS.initial);

const narrowSidebarListeners = new Set<(v: boolean) => void>();
let narrowSidebarOpen = false;

/**
 * Whether the sidebar is open (full) or collapsed to the rail, and a toggle.
 * The item page and the board editor keep their own choice, which starts
 * collapsed. On narrow windows it starts collapsed and a toggle only lasts
 * until the window gets wide again.
 */
export function useSidebarOpen(): [boolean, (open: boolean) => void] {
  const focus = isFocusPage(useLocation().pathname);
  const [general, setGeneral] = useDevicePref<boolean>('pref.sidebar', true);
  const [focused, setFocused] = useDevicePref<boolean>('pref.sidebarFocus', false);
  const narrow = useWindowWidth() < NARROW_SIDEBAR;
  const [narrowOpen, setNarrowOpen] = useState(narrowSidebarOpen);
  useEffect(() => {
    narrowSidebarListeners.add(setNarrowOpen);
    return () => {
      narrowSidebarListeners.delete(setNarrowOpen);
    };
  }, []);
  useEffect(() => {
    if (!narrow) setNarrowShared(false);
  }, [narrow]);
  if (narrow) return [narrowOpen, setNarrowShared];
  return focus ? [focused, setFocused] : [general, setGeneral];
}

function setNarrowShared(v: boolean) {
  narrowSidebarOpen = v;
  narrowSidebarListeners.forEach((l) => l(v));
}

/** The width the sidebar takes right now: 0 when Tab hid it or it is the phone's menu, the rail, or its set width. */
export function useSidebarSpace() {
  const [open] = useSidebarOpen();
  const [width] = useSidebarWidth();
  const hidden = usePanelsHidden();
  const phone = useIsPhone();
  if (hidden || phone) return 0;
  return open ? clampWidth(width, SIDEBAR) : RAIL_W;
}
