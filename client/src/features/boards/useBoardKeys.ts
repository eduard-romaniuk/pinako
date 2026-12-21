import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { redo, undo, type History } from '@/lib/history';
import { matches } from '@/lib/shortcuts';
import type { Tool } from './BoardCanvas';
import { applyPatches, ARRANGE, BOARD_TOOLS, commit, dialogOpen, typing } from './boardEdits';
import { boundsOfAll, shifted, stepZoom, type Arrange } from './doc';
import { carried, type effectiveFlags } from './groups';
import type { BoardDoc, BoardElement, Rect, View } from './types';

type Set_<T> = Dispatch<SetStateAction<T>>;

/** What the board's keys read and do; the editor hands over its latest state on every render. */
export interface BoardKeys {
  editable: boolean;
  view: View | null;
  selected: ReadonlySet<string>;
  selection: BoardElement[];
  flags: ReturnType<typeof effectiveFlags>;
  fit: (area?: Rect | null) => void;
  zoomTo: (scale: number) => void;
  open: (id: string) => void;
  viewLarge: () => void;
  startEditing: (id: string) => void;
  selectableIds: () => string[];
  removeSelected: () => void;
  removeHoveredColour: () => boolean;
  duplicateSelected: () => void;
  groupSelected: () => void;
  ungroupSelected: () => void;
  arrangeSelected: (how: Arrange) => void;
  toggleFlag: (flag: 'locked' | 'hidden') => void;
  toggleLayers: () => void;
  setHist: Set_<History<BoardDoc>>;
  setSelected: Set_<ReadonlySet<string>>;
  setTool: Set_<Tool>;
  setSticky: (on: boolean) => void;
  setShift: (on: boolean) => void;
  setSpace: (on: boolean) => void;
  setDrawer: (on: boolean) => void;
  setExporting: (on: boolean) => void;
  setMenu: (menu: null) => void;
  setRenaming: (id: null) => void;
  setPaletteEdit: (edit: null) => void;
}

/**
 * The board's keyboard: tools, undo, zoom, arrows, Delete, Escape, Enter and
 * the held Shift and Space. Returns `spaceTap`: Space alone opens the
 * lightbox, Space held to pan must not, so a pan clears it.
 */
export function useBoardKeys(state: BoardKeys) {
  const keys = useRef(state);
  keys.current = state;
  const spaceTap = useRef(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = keys.current;
      if (e.key === 'Shift') k.setShift(true);
      if (typing(e.target) || dialogOpen()) return;
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === ' ' && !mod) {
        e.preventDefault();
        if (!e.repeat) spaceTap.current = true;
        k.setSpace(true);
        return;
      }
      if (boardKey(e, k)) {
        e.preventDefault();
        return;
      }
      if (mod && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'z' && k.editable) {
          e.preventDefault();
          k.setHist((h) => (e.shiftKey ? redo(h) : undo(h)));
        } else if (key === 'y' && k.editable) {
          e.preventDefault();
          k.setHist(redo);
        } else if (key === 'a') {
          e.preventDefault();
          k.setSelected(new Set(k.selectableIds()));
        } else if (k.view && (e.key === '=' || e.key === '+' || e.code === 'NumpadAdd')) k.zoomTo(stepZoom(k.view.scale, 1));
        else if (k.view && (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract')) k.zoomTo(stepZoom(k.view.scale, -1));
        else if (e.key === '0' || e.code === 'Numpad0') k.fit();
        else if (e.key === '1') k.zoomTo(1);
        return;
      }
      if (e.altKey) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (k.editable && k.selected.size) {
          e.preventDefault();
          if (!k.removeHoveredColour()) k.removeSelected();
        }
      } else if (e.key === 'Escape') {
        k.setMenu(null);
        k.setDrawer(false);
        k.setRenaming(null);
        k.setPaletteEdit(null);
        k.setTool((t) => (t === 'hand' ? t : 'select'));
        k.setSelected((p) => (p.size ? new Set() : p));
      } else if (e.key === 'Enter') {
        const one = k.selection.length === 1 ? k.selection[0]! : null;
        if (one && one.type === 'text') {
          e.preventDefault();
          if (k.editable) k.startEditing(one.id);
        } else if (one) k.open(one.id);
      } else if (e.key.startsWith('Arrow') && k.editable && k.selected.size) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        // a frame takes its contents along; locked elements stay put
        k.setHist((h) => {
          const moving = carried(h.present, new Set([...k.selected].filter((i) => !k.flags.locked.has(i))));
          const patches = new Map(
            h.present.elements.filter((x) => moving.has(x.id)).map((x): [string, Partial<BoardElement>] => {
              const m = shifted(x, dx, dy);
              return [x.id, { x: m.x, y: m.y, ...(m.points ? { points: m.points } : {}) }];
            }),
          );
          return commit(h, applyPatches(h.present, patches));
        });
      }
    };
    /** The keys the user can change; true when the key was one of them. */
    const boardKey = (e: KeyboardEvent, k: typeof keys.current): boolean => {
      const tool = (t: Tool) => {
        k.setSticky(false);
        k.setDrawer(false);
        k.setTool(t);
      };
      const edit = (fn: () => void) => {
        if (k.editable) fn();
      };
      if (matches(e, 'board.fit')) k.fit();
      else if (matches(e, 'board.zoomSelection')) k.fit(boundsOfAll(k.selection) ?? undefined);
      else if (matches(e, 'board.select')) k.setTool('select');
      else if (matches(e, 'board.hand')) k.setTool('hand');
      else if (matches(e, 'board.layers')) k.toggleLayers();
      else if (matches(e, 'board.export')) {
        k.setMenu(null);
        k.setExporting(true);
      } else {
        const t = BOARD_TOOLS.find(([id]) => matches(e, id));
        if (t) edit(() => tool(t[1]));
        else if (matches(e, 'board.duplicate')) edit(k.duplicateSelected);
        else if (matches(e, 'board.group')) edit(k.groupSelected);
        else if (matches(e, 'board.ungroup')) edit(k.ungroupSelected);
        else if (matches(e, 'board.lock')) edit(() => k.toggleFlag('locked'));
        else if (matches(e, 'board.hide')) edit(() => k.toggleFlag('hidden'));
        else {
          const arrange = ARRANGE.find(([id]) => matches(e, id));
          if (!arrange) return false;
          edit(() => k.arrangeSelected(arrange[1]));
        }
      }
      return true;
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') keys.current.setShift(false);
      if (e.key === ' ') {
        keys.current.setSpace(false);
        if (spaceTap.current && !dialogOpen() && !typing(e.target)) keys.current.viewLarge();
        spaceTap.current = false;
      }
    };
    const onBlur = () => {
      spaceTap.current = false;
      keys.current.setSpace(false);
      keys.current.setShift(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);
  return spaceTap;
}
