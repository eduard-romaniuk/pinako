import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { useCan } from '@/api/queries';
import { TABS as GOTO_TABS } from '@/features/goto/goto';
import { toggleGoTo } from '@/features/goto/store';
import { panelsHidden, togglesPanels, togglePanels } from '@/lib/panels';
import { currentShortcutContext, matches, showsAnywhere } from '@/lib/shortcuts';
import { useSidebarOpen } from '@/lib/shellLayout';

const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

const narrow = () => matchMedia('(max-width: 760px)').matches;

const isZoomKey = (e: KeyboardEvent) =>
  ['=', '+', '-', '_', '0'].includes(e.key) || ['NumpadAdd', 'NumpadSubtract', 'Numpad0'].includes(e.code);

/** App-wide keys (by default Ctrl + J Go to, / search, U Upload, Tab the panels, [ the sidebar); the user can change them. F1 is the cheatsheet's (lib/shortcuts). */
export function Shortcuts() {
  const navigate = useNavigate();
  const can = useCan();
  const canGoTo = GOTO_TABS.some((t) => can(t.privilege));
  const [sidebarOpen, setSidebarOpen] = useSidebarOpen();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Browser zoom is only reachable from the browser's menu: Ctrl+= / Ctrl+-
      // / Ctrl+0 never zoom the page (item lists use = and - for tile size,
      // the item page zooms the image).
      if ((e.ctrlKey || e.metaKey) && !e.altKey && isZoomKey(e)) {
        e.preventDefault();
        return;
      }
      // a practice session has the whole screen and keys of its own
      if (!showsAnywhere(currentShortcutContext())) return;
      const isTyping = typing(e.target);
      // Tab keeps moving focus in fields, dialogs and on narrow screens.
      const dialogOpen = document.querySelector('[role="dialog"]') !== null;
      if (togglesPanels(e, isTyping, dialogOpen) && !narrow()) {
        e.preventDefault();
        togglePanels();
        return;
      }
      // Go to (Ctrl + J) opens from anywhere, even while typing, instead of
      // the browser's Downloads; so does any app-wide key with Ctrl or Alt.
      const plain = !(e.ctrlKey || e.metaKey || e.altKey);
      if (isTyping && plain) return;
      if (matches(e, 'anywhere.goto')) {
        e.preventDefault();
        if (canGoTo) toggleGoTo();
      } else if (isTyping) {
        return;
      } else if (matches(e, 'anywhere.search')) {
        const input = document.querySelector<HTMLInputElement>('[data-search-input]');
        if (input) {
          e.preventDefault();
          input.focus();
        }
      } else if (matches(e, 'anywhere.upload')) {
        e.preventDefault();
        navigate('/upload');
      } else if (matches(e, 'anywhere.sidebar') && !panelsHidden() && !narrow()) {
        // collapses the sidebar to its rail and opens it again
        e.preventDefault();
        setSidebarOpen(!sidebarOpen);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [navigate, canGoTo, sidebarOpen, setSidebarOpen]);

  // Ctrl + wheel (and touchpad pinch) never zooms the page either. The item
  // grid uses it for tile size, the item page to zoom the image.
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) e.preventDefault();
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => window.removeEventListener('wheel', onWheel);
  }, []);

  return null;
}
