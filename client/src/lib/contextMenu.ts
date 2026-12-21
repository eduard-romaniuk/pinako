/**
 * Never show the browser's own right-click menu. Pinako's menus open from
 * React `onContextMenu` handlers, which run before this window listener.
 */
export function blockBrowserMenu(target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window) {
  const block = (e: Event) => e.preventDefault();
  target.addEventListener('contextmenu', block);
  return () => target.removeEventListener('contextmenu', block);
}
