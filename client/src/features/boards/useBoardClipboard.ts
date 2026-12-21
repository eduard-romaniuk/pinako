import { useEffect, useRef } from 'react';
import { dialogOpen, typing } from './boardEdits';
import { itemIdsIn, storedElements } from './clipboard';

type Point = { x: number; y: number };

export interface BoardClipboard {
  editable: boolean;
  /** Puts the selection on the clipboard; false when there was nothing to copy. */
  copySelection: (to?: DataTransfer) => boolean;
  pasteSnippets: (snippets: ReturnType<typeof storedElements>, at: Point) => unknown;
  placeFiles: (files: File[], at: Point) => unknown;
  placeIds: (ids: number[], at: Point) => unknown;
  /** Where a paste lands. */
  pasteSpot: () => Point;
}

/** Copy and paste go through the browser's own events, so they reach the system clipboard too. */
export function useBoardClipboard(state: BoardClipboard) {
  const act = useRef(state);
  act.current = state;
  useEffect(() => {
    const blocked = (e: Event) => typing(e.target) || dialogOpen();
    const onCopy = (e: ClipboardEvent) => {
      if (blocked(e) || window.getSelection()?.toString()) return;
      if (act.current.copySelection(e.clipboardData ?? undefined)) e.preventDefault();
    };
    const onPaste = (e: ClipboardEvent) => {
      const a = act.current;
      if (blocked(e) || !a.editable || !e.clipboardData) return;
      const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'));
      const text = e.clipboardData.getData('text/plain');
      const copied = storedElements(text);
      const ids = copied.length ? [] : itemIdsIn(text, window.location.origin);
      if (!files.length && !copied.length && !ids.length) return;
      e.preventDefault();
      const at = a.pasteSpot();
      if (copied.length) void a.pasteSnippets(copied, at);
      else if (ids.length) void a.placeIds(ids, at);
      else void a.placeFiles(files, at);
    };
    document.addEventListener('copy', onCopy);
    document.addEventListener('paste', onPaste);
    return () => {
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('paste', onPaste);
    };
  }, []);
}
