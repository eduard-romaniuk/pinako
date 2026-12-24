import { useCallback, useSyncExternalStore } from 'react';

/*
 * The two questions the layout asks about the device. Script asks them here;
 * CSS asks them with [data-phone] and [data-touch] on <html>, which this file
 * keeps in step, so the two can never disagree.
 */

/**
 * The phone layout: a window under 760 px wide, or a phone held sideways
 * (wider than that, but a touch screen under 500 px tall).
 */
export const PHONE_QUERY = '(max-width: 759.98px), (pointer: coarse) and (max-height: 499.98px)';
/** A touch device: the main pointer is a finger. A tablet with a mouse is not one. */
export const TOUCH_QUERY = '(pointer: coarse)';
const LANDSCAPE_QUERY = '(orientation: landscape)';

// Unit tests run without a window.
const media = (query: string) => (typeof window === 'undefined' ? null : window.matchMedia(query));

const phone = media(PHONE_QUERY);
const touch = media(TOUCH_QUERY);
const landscape = media(LANDSCAPE_QUERY);

export const isPhone = () => !!phone?.matches;
export const isTouch = () => !!touch?.matches;

function mark() {
  document.documentElement.toggleAttribute('data-phone', isPhone());
  document.documentElement.toggleAttribute('data-touch', isTouch());
}
// Listening first, so the attributes are right before anything renders again.
phone?.addEventListener('change', mark);
touch?.addEventListener('change', mark);
if (phone) mark();

/** Calls `l` when the window becomes the phone layout or stops being it. */
export function onPhoneChange(l: () => void) {
  phone?.addEventListener('change', l);
  return () => phone?.removeEventListener('change', l);
}

function useMatches(list: MediaQueryList | null) {
  const subscribe = useCallback(
    (l: () => void) => {
      list?.addEventListener('change', l);
      return () => list?.removeEventListener('change', l);
    },
    [list],
  );
  return useSyncExternalStore(subscribe, () => !!list?.matches);
}

/** Whether to draw the phone layout. */
export const useIsPhone = () => useMatches(phone);
/** Whether to follow the touch rules, whatever the window's size. */
export const useIsTouch = () => useMatches(touch);
export const useIsLandscape = () => useMatches(landscape);
