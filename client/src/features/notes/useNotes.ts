import { createContext, useContext, useEffect, useState } from 'react';
import { useCan } from '@/api/queries';
import type { Item, Note } from '@/api/types';
import { toast } from '@/components/ui/Toast';
import { useSaveItem } from '@/features/item/useSaveItem';
import type { ViewTransform } from '@/features/viewer-tools/viewTransform';
import { useAccountPref } from '@/lib/accountPrefs';
import { matches } from '@/lib/shortcuts';
import type { Rect } from './rect';

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

/** What the notes on one item are doing; reset when the item changes. */
interface State {
  id: number;
  /** The selected note: highlighted, with its text (and handles for editors). */
  active: number | null;
  /** Hovered here or in the inspector list. */
  hover: number | null;
  /** Waiting for a box to be dragged on the image. */
  drawing: boolean;
  /** A new box waiting for its text. */
  draft: Rect | null;
  /** Bumped to scroll the active note into view. */
  reveal: number;
}

const fresh = (id: number): State => ({
  id,
  active: null,
  hover: null,
  drawing: false,
  draft: null,
  reveal: 0,
});

export interface NotesCtl {
  item: Item;
  /** The notes as shown: the saved ones, or a change that is being saved. */
  notes: Note[];
  shown: boolean;
  setShown: (shown: boolean) => void;
  /** Has `items:edit:notes`, and not on a phone. */
  canEdit: boolean;
  /** Flipped or rotated: notes show but can't be edited. */
  paused: boolean;
  /** canEdit and not paused. */
  editable: boolean;
  active: number | null;
  hover: number | null;
  drawing: boolean;
  draft: Rect | null;
  reveal: number;
  setHover: (i: number | null) => void;
  /** Select a note (null deselects); `reveal` scrolls it into view. */
  select: (i: number | null, reveal?: boolean) => void;
  startAdd: () => void;
  setDraft: (r: Rect | null) => void;
  /** Leaves drawing, the draft and the selection. Returns whether there was anything to leave. */
  escape: () => boolean;
  /** Saves the whole list; the shown notes follow at once and go back if saving fails. */
  save: (notes: Note[]) => Promise<boolean>;
}

/**
 * The notes of the item open on the item page, for the viewer and the
 * inspector. `readOnly` where they can only be read (a phone).
 */
export function useNotes(item: Item | undefined, transform: ViewTransform, readOnly = false): NotesCtl | null {
  const can = useCan();
  const [shown, setShown] = useAccountPref<boolean>('pref.notes.shown', true);
  const id = item?.id ?? 0;
  const [raw, setState] = useState<State>(() => fresh(id));
  const state = raw.id === id ? raw : fresh(id);
  const set = (patch: Partial<State>) => setState((s) => ({ ...(s.id === id ? s : fresh(id)), ...patch }));
  const [pending, setPending] = useState<{ id: number; notes: Note[] } | null>(null);
  const saveItem = useSaveItem(item ?? ({ id: 0, version: 0 } as Item));

  const canEdit = can('items:edit:notes') && !readOnly;
  const paused = transform.flipH || transform.flipV || transform.rotate !== 0;
  const editable = canEdit && !paused;
  const notes = pending && pending.id === id ? pending.notes : (item?.notes ?? []);

  const ctl: NotesCtl | null = item
    ? {
        item,
        notes,
        shown,
        setShown: (v) => {
          setShown(v);
          if (!v) set({ active: null, hover: null });
        },
        canEdit,
        paused,
        editable,
        active: state.active !== null && state.active < notes.length ? state.active : null,
        hover: state.hover,
        drawing: state.drawing,
        draft: state.draft,
        reveal: state.reveal,
        setHover: (i) => set({ hover: i }),
        select: (i, reveal = false) => {
          if (i !== null && !shown) setShown(true);
          set({
            active: i,
            draft: null,
            drawing: false,
            ...(reveal && i !== null ? { reveal: state.reveal + 1 } : {}),
          });
        },
        startAdd: () => {
          if (!editable) return;
          if (!shown) setShown(true);
          set({ drawing: true, draft: null, active: null });
        },
        setDraft: (r) => set({ draft: r, drawing: false }),
        escape: () => {
          if (!state.drawing && !state.draft && state.active === null) return false;
          set({ drawing: false, draft: null, active: null });
          return true;
        },
        save: async (next) => {
          setPending({ id, notes: next });
          try {
            await saveItem({ notes: next });
            return true;
          } catch (e) {
            toast(e instanceof Error ? e.message : 'Saving the note failed.', 'error');
            return false;
          } finally {
            setPending((p) => (p && p.notes === next ? null : p));
          }
        },
      }
    : null;

  // N shows or hides the notes, Shift + N adds one (or the user's keys), Delete removes the selected one.
  useEffect(() => {
    if (!ctl) return;
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      if (matches(e, 'item.addNote')) ctl.startAdd();
      else if (matches(e, 'item.notes')) {
        if (ctl.notes.length) ctl.setShown(!ctl.shown);
        else return;
      } else if (e.ctrlKey || e.metaKey || e.altKey) return;
      else if ((e.key === 'Delete' || e.key === 'Backspace') && ctl.editable && ctl.active !== null) {
        const gone = ctl.active;
        ctl.select(null);
        ctl.save(ctl.notes.filter((_, i) => i !== gone));
      } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return ctl;
}

export const NotesContext = createContext<NotesCtl | null>(null);

/** The item page's notes, or null elsewhere (the list's inspector). */
export const useNotesCtl = () => useContext(NotesContext);
