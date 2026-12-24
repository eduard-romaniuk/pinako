import { byFinger, isEditable } from './longPress';

/** On touch the browser's own menu is the only way to paste into a field or copy selected text. */
function needsBrowserMenu(e: Event) {
  if (!byFinger()) return false;
  const selection = window.getSelection();
  return isEditable(e.target) || (!!selection && !selection.isCollapsed && selection.containsNode(e.target as Node, true));
}

/**
 * Never show the browser's own right-click menu. Pinako's menus open from
 * React `onContextMenu` handlers, which run before this window listener.
 */
export function blockBrowserMenu(target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window) {
  const block = (e: Event) => {
    if (!needsBrowserMenu(e)) e.preventDefault();
  };
  target.addEventListener('contextmenu', block);
  return () => target.removeEventListener('contextmenu', block);
}
