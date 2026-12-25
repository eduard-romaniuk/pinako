import { Eraser, Pencil, Shapes, Type as TypeIcon, Hand, Minus, MousePointer2, Plus, Redo2, Scan, Undo2, Frame as FrameIcon, ImageDown, MoreVertical, Layers, Palette as PaletteIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useCan } from '@/api/queries';
import { cx, ErrorBox, IconButton, Spinner } from '@/components/ui';
import { ContextMenu } from '@/components/ui/ContextMenu';
import { EditableText } from '@/components/ui/EditableText';
import { toast } from '@/components/ui/Toast';
import { Tooltip } from '@/components/ui/Tooltip';
import { ITEMS_TYPE } from '@/features/folders/useItemDrop';
import { invalidateLibrary } from '@/features/items/bulk';
import { useAccountPref } from '@/lib/accountPrefs';
import { useDevicePref } from '@/lib/devicePref';
import { panelsHidden, setPanelsHidden, usePanelsHidden } from '@/lib/panels';
import { useIsPhone, useIsTouch } from '@/lib/device';
import { BarButton, MenuButton } from '@/components/ui/PhoneBar';
import { thumbSrc } from '@/lib/media';
import { plural } from '@/lib/format';
import { Lightbox } from '@/features/items/Lightbox';
import { filesFromDrop, hasFiles } from '@/features/upload/store';
import { ADD_PANEL, AddItemsPanel } from './AddItemsPanel';
import { BoardCanvas, DRAW_TOOLS, type NewElement, type Tool } from './BoardCanvas';
import { ColorPicker } from '@/components/ui/ColorPicker';
import { addColour, bandAt, changeColour, coloursOf, NAME_ROW, removeColour, renamePalette } from './palette';
import { fetchBoardItems, useBoard } from './api';
import { linksText, storeElements, storedElements } from './clipboard';
import { newId, addItems, arrange as arrangeDoc, boundsOfAll, centreOn, keepCentre, centredOrigin, copyElements, duplicate, fitView, intersects, pasteElements, placedSize, removeElements, stepZoom, toBoard, updateElements, zoomAt, type Arrange } from './doc';
import { uploadToInbox } from './dropUpload';
import { GRID } from './snapping';
import { assignFrames, centreInFrame, hasContents, nextFrameName, removeFrames } from './frames';
import { carried, effectiveFlags, expandSelection, groupElements, moveLayers, setFlag, ungroupElements, withoutHidden, type LayerDrop } from './groups';
import { LayersPanel } from './LayersPanel';
import { boardColours } from './styleMenu';
import { ToolPanel } from './ToolPanel';
import { fitText } from './text';
import { TextEditor } from './TextEditor';
import { readToolStyle, saveToolStyle, type ToolStyle } from './toolStyle';
import { DeleteFrameDialog } from './DeleteFrameDialog';
import { ExportDialog } from './ExportDialog';
import { FrameNameEditor } from './FrameNameEditor';
import { Minimap } from './Minimap';
import { canRedo, canUndo, redo, start, undo } from '@/lib/history';
import { applyPatches, commit } from './boardEdits';
import { useBoardClipboard } from './useBoardClipboard';
import { useBoardKeys } from './useBoardKeys';
import { boardMenuItems } from './boardMenus';
import s from './BoardEditor.module.css';
import { preloadBoardFonts } from './fonts';
import type { Board, BoardDoc, BoardElement, BoardItem, View } from './types';
import { useBoardSync } from './useBoardSync';
import { useShortcutContext, withKey } from '@/lib/shortcuts';

/** A new state of the board: the tree of frames and groups is tidied, and arrows stuck to elements follow them. */
const viewKey = (id: number) => `pinako.board.view.${id}`;
// The highlighter lives in the pen's panel and arrows in the shape's, so they have no buttons of their own.
const DRAWING_TOOLS: { tool: Tool; also?: Tool; label: string; key: string; icon: typeof TypeIcon }[] = [
  { tool: 'text', label: 'Text', key: 'board.text', icon: TypeIcon },
  { tool: 'pen', also: 'highlighter', label: 'Pen', key: 'board.pen', icon: Pencil },
  { tool: 'eraser', label: 'Eraser', key: 'board.eraser', icon: Eraser },
  { tool: 'shape', also: 'arrow', label: 'Shape', key: 'board.shape', icon: Shapes },
  { tool: 'frame', label: 'Frame', key: 'board.frame', icon: FrameIcon },
  { tool: 'palette', label: 'Palette', key: 'board.palette', icon: PaletteIcon },
];
/** A palette's name as a file name. */


function readView(id: number): View | null {
  try {
    const v = JSON.parse(localStorage.getItem(viewKey(id)) ?? 'null') as View | null;
    return v && [v.x, v.y, v.scale].every(Number.isFinite) ? v : null;
  } catch {
    return null;
  }
}

/**
 * The stage's size. `onResize` hears each change from a size that was already
 * set, in the same update, so a view that follows it never shows a frame out of step.
 */
function useSize(ref: React.RefObject<HTMLElement | null>, onResize?: (from: { w: number; h: number }, to: { w: number; h: number }) => void) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const last = useRef(size);
  const listener = useRef(onResize);
  listener.current = onResize;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (!e) return;
      const next = { w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) };
      const prev = last.current;
      if (next.w === prev.w && next.h === prev.h) return;
      last.current = next;
      if (prev.w > 0 && prev.h > 0 && next.w > 0 && next.h > 0) listener.current?.(prev, next);
      setSize(next);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

/** The page at /board/:id: loads the board and shows the editor. */
export function BoardPage() {
  const id = Number(useParams().id);
  const q = useBoard(id);
  if (q.isPending)
    return (
      <div className={s.center}>
        <Spinner />
      </div>
    );
  if (q.isError)
    return (
      <div className={s.center}>
        <ErrorBox error={q.error} />
      </div>
    );
  // A new copy of the board (after a conflict) starts the editor afresh.
  return <BoardEditor key={q.dataUpdatedAt} board={q.data} reload={() => void q.refetch()} />;
}

const BACKGROUND_GAP = GRID;

function BoardEditor({ board, reload }: { board: Board; reload: () => void }) {
  useShortcutContext('board');
  const can = useCan();
  const nav = useNavigate();
  const canEdit = can('boards:edit');

  const [hist, setHist] = useState(() => start(board.doc));
  const doc = hist.present;
  const [items, setItems] = useState<ReadonlyMap<number, BoardItem>>(() => new Map(board.items.map((i) => [i.id, i])));
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [tool, setTool] = useState<Tool>('select');
  const [space, setSpace] = useState(false);
  const [shift, setShift] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [menu, setMenu] = useState<{ id: string | null; at: { x: number; y: number } } | null>(null);
  // Changes while a menu slider moves (opacity, thickness, size): shown on the board, kept out of the undo history until released.
  const [preview, setPreview] = useState<ReadonlyMap<string, Partial<BoardElement>> | null>(null);
  const [style, setStyle] = useState<ToolStyle>(readToolStyle);
  // A drawing tool stays chosen after one use: held Shift at the time, or a double-click on its button.
  const [sticky, setSticky] = useState(false);
  // The text whose words are being typed; a new one is not on the board until it has words.
  const [editing, setEditing] = useState<{ el: BoardElement; isNew: boolean } | null>(null);
  const [picker, setPicker] = useState<{ at: { x: number; y: number }; initial: string | null; done: (hex: string) => void } | null>(null);
  // a palette colour being added (band null) or changed
  const [paletteEdit, setPaletteEdit] = useState<{ id: string; band: number | null; at: { x: number; y: number } } | null>(null);
  // the minimap follows the account
  const [showMap, setShowMap] = useAccountPref<boolean>('board.minimap', true);
  const [exporting, setExporting] = useState(false);
  // the frame the export dialog starts on
  const [exportFrame, setExportFrame] = useState<string | null>(null);
  const [layers, setLayers] = useState(false);
  // Add items and Layers sit beside the board and push it; on a phone-sized window they open over it.
  const docked = !useIsPhone();
  const [drawerWidth, setDrawerWidth] = useDevicePref<number>('pref.boardAddWidth', ADD_PANEL.initial);
  // Tab hides them with the other panels and brings them back as they were.
  const hiddenByTab = usePanelsHidden();
  // a frame whose name is being typed on the board
  const [renaming, setRenaming] = useState<string | null>(null);
  // On a phone boards are for looking at. Not while something is typed: a
  // keyboard that makes a tablet's window short must not end the typing.
  const touch = useIsTouch();
  const phoneView = touch && !docked && !editing && !renaming;
  const editable = canEdit && !phoneView;
  /** Nothing can be changed and there is no mouse: fingers only move around, and a tap opens an item. */
  const viewing = touch && !editable;
  const drawerShown = drawer && editable && !hiddenByTab;
  const layersShown = layers && !hiddenByTab && !phoneView;
  // frames waiting for the answer to "delete the contents too?"
  const [deleting, setDeleting] = useState<string[] | null>(null);
  const [lightbox, setLightbox] = useState<{ items: BoardItem[]; start: number } | null>(null);
  const qc = useQueryClient();
  const canUpload = can('items:create');

  const wrap = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View | null>(() => readView(board.id));
  // Panels opening or closing beside the board keep the point in the middle where it is.
  const size = useSize(wrap, (from, to) => setView((v) => v && keepCentre(v, from, to)));

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const viewRef = useRef(view);
  viewRef.current = view;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const docRef = useRef(doc);
  docRef.current = doc;
  const flags = useMemo(() => effectiveFlags(doc), [doc]);
  const flagsRef = useRef(flags);
  flagsRef.current = flags;
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const shiftRef = useRef(shift);
  shiftRef.current = shift;
  // Where the pointer last was over the board (screen px in the stage), for pasting.
  const pointer = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => saveToolStyle(style), [style]);
  useEffect(preloadBoardFonts, []);
  const sync = useBoardSync({ board, doc, items, editable: canEdit, onConflict: reload });

  // The first view: where you left off, or the whole board.
  const fitRoom = phoneView ? 16 : undefined;
  useEffect(() => {
    if (view || !size.w) return;
    setView(fitView(boundsOfAll(doc.elements), size, fitRoom));
  }, [view, size, doc.elements, fitRoom]);
  useEffect(() => {
    if (!view) return;
    const t = setTimeout(() => localStorage.setItem(viewKey(board.id), JSON.stringify(view)), 300);
    return () => clearTimeout(t);
  }, [view, board.id]);
  // Left within that moment (a tap on an item right after a swipe), it is kept too.
  useEffect(
    () => () => {
      if (viewRef.current) localStorage.setItem(viewKey(board.id), JSON.stringify(viewRef.current));
    },
    [board.id],
  );

  // Became a phone's window (split screen): put the tools away.
  useEffect(() => {
    if (!phoneView) return;
    setTool('select');
    setDrawer(false);
    setLayers(false);
    setSelected(new Set());
  }, [phoneView]);

  const edit = useCallback((fn: (d: BoardDoc) => BoardDoc) => setHist((h) => commit(h, fn(h.present))), []);

  /** Back to the Select tool after one use, unless the tool is kept. Pen, highlighter and eraser always stay. */
  const afterUse = useCallback(
    (t: Tool, keep: boolean) => {
      if (keep || sticky || t === 'pen' || t === 'highlighter' || t === 'eraser') return;
      setTool('select');
    },
    [sticky],
  );

  const create = useCallback(
    (spec: NewElement) => {
      if (!editable) return;
      if (spec.type === 'text') {
        // typed first: it joins the board once it has words
        setSelected(new Set());
        setEditing({ el: { ...spec, id: newId(), ...fitText({ ...spec, id: '' } as BoardElement, { text: '' }) } as BoardElement, isNew: true });
        return;
      }
      const el = { ...spec, id: newId(), ...(spec.type === 'frame' ? { name: nextFrameName(docRef.current) } : {}) } as BoardElement;
      // a new frame takes in what it covers; anything else drawn inside a frame joins it
      setHist((h) => {
        const next = { ...h.present, elements: [...h.present.elements, el] };
        return commit(h, el.type === 'frame' ? assignFrames(next) : assignFrames(next, new Set([el.id])));
      });
      setSelected(new Set([el.id]));
      afterUse(spec.type === 'shape' ? 'shape' : spec.type === 'arrow' ? 'arrow' : spec.type === 'frame' ? 'frame' : spec.type === 'path' ? (spec.highlighter ? 'highlighter' : 'pen') : 'select', shiftRef.current);
    },
    [editable, afterUse],
  );
  const erase = useCallback((ids: string[]) => edit((d) => removeElements(d, new Set(ids))), [edit]);

  const startEditing = useCallback((id: string) => {
    const el = docRef.current.elements.find((e) => e.id === id);
    if (el && el.type === 'text') {
      setMenu(null);
      setEditing({ el, isNew: false });
    }
  }, []);
  const finishEditing = useCallback(
    (text: string) => {
      const cur = editingRef.current;
      setEditing(null);
      if (!cur) return;
      const { el, isNew } = cur;
      if (isNew) {
        if (!text.trim()) {
          afterUse('text', false);
          return;
        }
        const made = { ...el, ...fitText(el, { text }), text } as BoardElement;
        setHist((h) => commit(h, assignFrames({ ...h.present, elements: [...h.present.elements, made] }, new Set([made.id]))));
        setSelected(new Set([made.id]));
        afterUse('text', shiftRef.current);
        return;
      }
      if (text === (el.text ?? '')) return;
      if (!text.trim() && el.type === 'text') {
        edit((d) => removeElements(d, new Set([el.id])));
        return;
      }
      edit((d) => updateElements(d, new Map([[el.id, { ...fitText(el, { text }), text }]])));
    },
    [edit, afterUse],
  );
  const closeExport = useCallback(() => {
    setExporting(false);
    setExportFrame(null);
  }, []);

  const selection = useMemo(() => doc.elements.filter((e) => selected.has(e.id)), [doc.elements, selected]);
  // Forget selected elements that are gone (undo, remove).
  useEffect(() => {
    const ids = new Set(doc.elements.map((e) => e.id));
    setSelected((prev) => (prev.size && [...prev].some((i) => !ids.has(i)) ? new Set([...prev].filter((i) => ids.has(i))) : prev));
  }, [doc.elements]);

  // Picking a member of a group picks the whole group.
  const select = useCallback((ids: string[], how: 'set' | 'toggle' | 'add') => {
    const all = expandSelection(docRef.current, ids);
    setSelected((prev) => {
      if (how === 'set') return new Set(all);
      const next = new Set(prev);
      const allIn = all.length > 0 && all.every((i) => prev.has(i));
      for (const i of all) {
        if (how === 'toggle' && allIn) next.delete(i);
        else next.add(i);
      }
      return next;
    });
  }, []);
  /** Everything you can pick on the board: not hidden, not locked, and groups stand for their members. */
  const selectableIds = useCallback(() => docRef.current.elements.filter((e) => e.type !== 'group' && !flagsRef.current.hidden.has(e.id) && !flagsRef.current.locked.has(e.id)).map((e) => e.id), []);

  const placeItems = useCallback(
    (list: BoardItem[], at?: { x: number; y: number }) => {
      if (!editable || !list.length) return;
      setItems((prev) => new Map([...prev, ...list.map((i): [number, BoardItem] => [i.id, i])]));
      const sizes = list.map((i) => placedSize(i.canvasWidth, i.canvasHeight));
      const v = viewRef.current;
      const centre = v ? toBoard(v, { x: size.w / 2, y: size.h / 2 }) : { x: 0, y: 0 };
      const base = docRef.current;
      const r = addItems(base, list.map((i, n) => ({ item: i.id, ...sizes[n]! })), at ?? centredOrigin(sizes, centre));
      setHist((h) => commit(h, assignFrames(r.doc, new Set(r.added))));
      setSelected(new Set(r.added));
      // the first items of an empty board: show them all
      if (!at && base.elements.length === 0) setView(fitView(boundsOfAll(r.doc.elements), size));
    },
    [editable, size],
  );

  const placeIds = useCallback(
    async (ids: number[], at?: { x: number; y: number }) => {
      const need = ids.filter((i) => !items.has(i));
      let found: BoardItem[] = [];
      try {
        found = need.length ? await fetchBoardItems(need) : [];
      } catch (e) {
        toast(e instanceof Error ? e.message : 'Could not load the items', 'error');
        return;
      }
      const byId = new Map([...items, ...found.map((i): [number, BoardItem] => [i.id, i])]);
      const list = ids.map((i) => byId.get(i)).filter((i): i is BoardItem => !!i);
      if (list.length < ids.length) toast(`${ids.length - list.length} of the items could not be found.`, 'error');
      placeItems(list, at);
    },
    [items, placeItems],
  );

  /** The board point to paste at: under the pointer, or the middle of the view. */
  const pasteSpot = useCallback(
    (at?: { x: number; y: number }) => {
      const v = viewRef.current;
      if (!v) return { x: 0, y: 0 };
      const p = at ?? pointer.current ?? { x: size.w / 2, y: size.h / 2 };
      const b = toBoard(v, p);
      return { x: Math.round(b.x), y: Math.round(b.y) };
    },
    [size],
  );

  const uploading = useRef(false);
  /** Image files from the computer: into the library's Inbox, then onto the board. */
  const placeFiles = useCallback(
    async (files: File[], at?: { x: number; y: number }) => {
      if (!editable || !files.length) return;
      if (!canUpload) {
        toast('You are not allowed to upload items.', 'error');
        return;
      }
      if (uploading.current) {
        toast('Still uploading the previous files.', 'info');
        return;
      }
      uploading.current = true;
      toast(files.length === 1 ? 'Uploading 1 file…' : `Uploading ${files.length} files…`, 'info');
      try {
        const r = await uploadToInbox(files, (done, total) => done < total && toast(`Uploading ${done + 1} of ${total}…`, 'info'));
        invalidateLibrary(qc);
        if (r.ids.length) await placeIds(r.ids, at);
        const fresh = r.ids.length - r.existing;
        const parts = [
          fresh ? `${fresh} added to the Inbox` : '',
          r.existing ? `${r.existing} already in the library` : '',
          r.failed.length ? `${r.failed.length} failed (${r.failed[0]!.name}: ${r.failed[0]!.reason})` : '',
        ].filter(Boolean);
        toast(parts.join(', ') || 'Nothing to upload', r.failed.length ? 'error' : 'ok');
      } finally {
        uploading.current = false;
      }
    },
    [editable, canUpload, placeIds, qc],
  );

  const copySelection = useCallback(
    (dt?: DataTransfer) => {
      const snippets = copyElements(docRef.current, selectedRef.current).filter((e) => e.type !== 'frame' && e.type !== 'group');
      if (!snippets.length) return false;
      const text = linksText(snippets, window.location.href) || 'Pinako board elements';
      storeElements(snippets, text);
      if (dt) dt.setData('text/plain', text);
      else void navigator.clipboard?.writeText(text).catch(() => {});
      toast(snippets.length === 1 ? 'Copied 1 element' : `Copied ${snippets.length} elements`);
      return true;
    },
    [],
  );

  /** Paste copied elements (also from another board) centred on `at`. */
  const pasteSnippets = useCallback(
    async (snippets: ReturnType<typeof storedElements>, at: { x: number; y: number }) => {
      if (!editable || !snippets.length) return;
      const missing = [...new Set(snippets.flatMap((e) => (e.item !== undefined && !items.has(e.item) ? [e.item] : [])))];
      if (missing.length) {
        try {
          const found = await fetchBoardItems(missing);
          setItems((prev) => new Map([...prev, ...found.map((i): [number, BoardItem] => [i.id, i])]));
        } catch (e) {
          toast(e instanceof Error ? e.message : 'Could not load the items', 'error');
          return;
        }
      }
      const r = pasteElements(docRef.current, snippets, at);
      setHist((h) => commit(h, assignFrames(r.doc, new Set(r.added))));
      setSelected(new Set(r.added));
    },
    [editable, items],
  );

  /** Delete elements; frames go too, and their contents with them only when asked. */
  const removeIds = useCallback(
    (ids: ReadonlySet<string>, withContents: boolean) =>
      edit((d) => {
        const frames = new Set([...ids].filter((i) => d.elements.find((e) => e.id === i)?.type === 'frame'));
        return removeFrames(removeElements(d, new Set([...ids].filter((i) => !frames.has(i)))), frames, withContents);
      }),
    [edit],
  );
  const removeSelected = useCallback(() => {
    // locked elements stay until they are unlocked
    const ids = new Set([...selectedRef.current].filter((i) => !flagsRef.current.locked.has(i)));
    if (!ids.size) return;
    if (hasContents(docRef.current, ids)) setDeleting([...ids]);
    else removeIds(ids, false);
  }, [removeIds]);
  const arrangeSelected = useCallback((how: Arrange) => edit((d) => arrangeDoc(d, new Set([...selected].filter((i) => !flags.locked.has(i))), how)), [edit, selected, flags]);
  const duplicateSelected = useCallback(() => {
    const r = duplicate(docRef.current, new Set([...selected].filter((i) => !flags.locked.has(i))));
    if (!r.added.length) return;
    setHist((h) => commit(h, assignFrames(r.doc, new Set(r.added))));
    setSelected(new Set(r.added));
  }, [selected, flags]);

  const groupSelected = useCallback(() => {
    setHist((h) => {
      const r = groupElements(h.present, selectedRef.current);
      return r.group ? commit(h, assignFrames(r.doc, new Set([r.group]))) : h;
    });
  }, []);
  const ungroupSelected = useCallback(() => edit((d) => ungroupElements(d, selectedRef.current).doc), [edit]);
  /** Lock or hide the selection (or unlock and show it, when all of it already is). */
  const toggleFlag = useCallback(
    (key: 'locked' | 'hidden') => {
      const ids = selectedRef.current;
      if (!ids.size) return;
      const on = docRef.current.elements.filter((e) => ids.has(e.id)).every((e) => e[key]);
      edit((d) => setFlag(d, ids, key, !on));
      // what is locked or hidden can't stay selected
      if (!on) setSelected(new Set());
    },
    [edit],
  );
  const setLayerFlag = useCallback(
    (ids: string[], key: 'locked' | 'hidden', value: boolean) => {
      edit((d) => setFlag(d, new Set(ids), key, value));
      if (value) {
        const gone = carried(docRef.current, new Set(ids));
        setSelected((p) => (p.size ? new Set([...p].filter((i) => !gone.has(i))) : p));
      }
    },
    [edit],
  );
  const renameElement = useCallback(
    (id: string, name: string) =>
      edit((d) => {
        const el = d.elements.find((e) => e.id === id);
        // a palette's card grows or shrinks by its name row
        const patch = el?.type === 'palette' ? renamePalette(el, name) : { name };
        return patch ? updateElements(d, new Map([[id, patch]])) : d;
      }),
    [edit],
  );
  /** Change one palette. */
  const patchPalette = useCallback((id: string, fn: (el: BoardElement) => Partial<BoardElement> | null) => {
    const el = docRef.current.elements.find((e) => e.id === id && e.type === 'palette');
    const patch = el ? fn(el) : null;
    if (patch) edit((d) => updateElements(d, new Map([[id, patch]])));
    return !!patch;
  }, [edit]);
  /** The palette band under the pointer, when one palette is selected. */
  const hoveredBand = useCallback((): { id: string; band: number } | null => {
    const sel = selectedRef.current;
    const v = viewRef.current;
    if (sel.size !== 1 || !v || !pointer.current) return null;
    const el = docRef.current.elements.find((e) => sel.has(e.id));
    if (el?.type !== 'palette' || flagsRef.current.locked.has(el.id)) return null;
    const band = bandAt(el, toBoard(v, pointer.current));
    return band === null ? null : { id: el.id, band };
  }, []);
  /** Delete over a band of the selected palette removes that colour. */
  const removeHoveredColour = useCallback(() => {
    const hit = hoveredBand();
    if (!hit) return false;
    if (!patchPalette(hit.id, (el) => removeColour(el, hit.band))) toast('A palette keeps at least one colour.', 'info');
    return true;
  }, [hoveredBand, patchPalette]);
  /** New palettes from the images' stored colours, each to the right of its image. */
  const extractPalettes = useCallback(
    (list: Omit<BoardElement, 'id'>[]) => {
      if (!list.length) return;
      const made = list.map((p) => ({ ...p, id: newId() }) as BoardElement);
      setHist((h) => commit(h, assignFrames({ ...h.present, elements: [...h.present.elements, ...made] }, new Set(made.map((m) => m.id)))));
      setSelected(new Set(made.map((m) => m.id)));
    },
    [],
  );
  /** A palette's Add row, or a double-click on it: add a colour, change the band, or rename. */
  const onPalette = useCallback(
    (id: string, at: { x: number; y: number }, how: 'add' | 'dbl') => {
      const el = docRef.current.elements.find((e) => e.id === id);
      if (!editable || el?.type !== 'palette' || flagsRef.current.locked.has(id)) return;
      setMenu(null);
      if (how === 'add') return setPaletteEdit({ id, band: null, at });
      const v = viewRef.current;
      const r = wrap.current?.getBoundingClientRect();
      const band = v ? bandAt(el, toBoard(v, { x: at.x - (r?.left ?? 0), y: at.y - (r?.top ?? 0) })) : null;
      if (band === null) setRenaming(id);
      else setPaletteEdit({ id, band, at });
    },
    [editable],
  );
  const moveLayer = useCallback(
    (ids: string[], target: string, how: LayerDrop) =>
      edit((d) => {
        const moved = moveLayers(d, ids, target, how);
        return moved !== d && how === 'into' ? centreInFrame(moved, ids, target) : moved;
      }),
    [edit],
  );
  const toggleLayers = useCallback(() => {
    // while Tab hides the panels, the button brings them back with Layers open
    const hidden = panelsHidden();
    if (hidden) setPanelsHidden(false);
    setLayers((on) => hidden || !on);
    setDrawer(false);
  }, []);
  const toggleDrawer = () => {
    const hidden = panelsHidden();
    if (hidden) setPanelsHidden(false);
    setDrawer((d) => hidden || !d);
    setLayers(false);
    setTool((t) => (DRAW_TOOLS.has(t) ? 'select' : t));
  };
  /** Picking from the Layers panel brings the element into view when it is off screen. */
  const pickLayers = useCallback(
    (ids: string[], how: 'set' | 'toggle') => {
      select(ids, how);
      const v = viewRef.current;
      const els = docRef.current.elements.filter((e) => ids.includes(e.id));
      const box = boundsOfAll(els);
      if (!v || !box || how !== 'set') return;
      const visible = { x: -v.x / v.scale, y: -v.y / v.scale, w: size.w / v.scale, h: size.h / v.scale };
      if (!intersects(box, visible)) setView(centreOn(v, { x: box.x + box.w / 2, y: box.y + box.h / 2 }, size));
    },
    [select, size],
  );

  const fit = useCallback((area = boundsOfAll(doc.elements)) => setView(fitView(area, size, fitRoom)), [doc.elements, size, fitRoom]);
  const zoomTo = useCallback(
    (scale: number) => view && setView(zoomAt(view, { x: size.w / 2, y: size.h / 2 }, scale)),
    [view, size],
  );

  const open = useCallback((id: string) => {
    const el = docRef.current.elements.find((e) => e.id === id);
    if (el?.item !== undefined) nav(`/item/${el.item}`);
  }, [nav]);
  // Keys.
  const viewLarge = useCallback(() => {
    const list = docRef.current.elements.filter((e) => selectedRef.current.has(e.id) && e.item !== undefined).map((e) => itemsRef.current.get(e.item!));
    const shown = [...new Map(list.filter((i): i is BoardItem => !!i && !!i.previewUrl).map((i) => [i.id, i])).values()];
    if (shown.length) setLightbox({ items: shown, start: shown[0]!.id });
  }, []);
  const spaceTap = useBoardKeys({ editable, view, selected, selection, flags, fit, zoomTo, open, viewLarge, startEditing, selectableIds, removeSelected, removeHoveredColour, duplicateSelected, groupSelected, ungroupSelected, arrangeSelected, toggleFlag, toggleLayers, setHist, setSelected, setTool, setSticky, setShift, setSpace, setDrawer, setExporting, setMenu, setRenaming, setPaletteEdit });
  useBoardClipboard({ editable, copySelection, pasteSnippets, placeFiles, placeIds, pasteSpot });

  const onCommit = useCallback((patches: Map<string, Partial<BoardElement>>) => edit((d) => applyPatches(d, patches)), [edit]);

  const toggleMap = () => setShowMap((on) => !on);
  /** A screen point (the menu's) as a point in the stage. */
  const menuPoint = (at: { x: number; y: number }) => {
    const r = wrap.current?.getBoundingClientRect();
    return { x: at.x - (r?.left ?? 0), y: at.y - (r?.top ?? 0) };
  };

  const colourCtx = {
    boardColours: boardColours(doc, items),
    pick: (initial: string | null, done: (hex: string) => void) => setPicker({ at: menu?.at ?? { x: 200, y: 200 }, initial, done }),
  };

  const menuItems = (id: string | null) =>
    boardMenuItems({ editable, viewing, phoneView, doc, items, view, selected, selection, flags, menu, showMap, colourCtx, nav, edit, onCommit, setPreview, setSelected, setExporting, setExportFrame, setRenaming, setPaletteEdit, patchPalette, pasteSnippets, pasteSpot, menuPoint, selectableIds, zoomTo, fit, toggleMap, startEditing, open, viewLarge, extractPalettes, groupSelected, ungroupSelected, copySelection, duplicateSelected, removeSelected, arrangeSelected, toggleFlag }, id);

  // not drawn: hidden elements, and a text while its words are being typed
  const hiddenIds = useMemo(() => (editing && !editing.isNew ? new Set([...flags.hidden, editing.el.id]) : flags.hidden), [editing, flags.hidden]);
  // groups are not things on the board, just a way to hold them together
  const shownCount = useMemo(() => doc.elements.filter((e) => e.type !== 'group').length, [doc.elements]);
  const minimapDoc = useMemo(() => {
    const shown = withoutHidden(doc);
    return { ...shown, elements: shown.elements.filter((e) => e.type !== 'group') };
  }, [doc]);
  const shownDoc = useMemo(() => (preview ? updateElements(doc, preview) : doc), [doc, preview]);
  const onBoardIds = useMemo(() => new Set(doc.elements.flatMap((e) => (e.item !== undefined ? [e.item] : []))), [doc.elements]);
  const bgGap = view ? BACKGROUND_GAP * view.scale : 0;
  const bgStyle: React.CSSProperties =
    doc.background === 'plain' || bgGap < 7
      ? {}
      : {
          backgroundImage: doc.background === 'dots' ? 'radial-gradient(var(--border) 1.2px, transparent 1.3px)' : 'linear-gradient(var(--border-soft) 1px, transparent 1px), linear-gradient(90deg, var(--border-soft) 1px, transparent 1px)',
          backgroundSize: `${bgGap}px ${bgGap}px`,
          backgroundPosition: `${view!.x}px ${view!.y}px`,
        };

  const emptyText = editable
    ? touch
      ? 'Tap + to add items from the library.'
      : 'Drop images from your computer, or press + to add items from the library.'
    : canEdit
      ? 'Hold an image in the library, tap More and choose Add to board.'
      : 'Nothing has been added yet.';
  const menuElement = menu?.id ? doc.elements.find((e) => e.id === menu.id) : undefined;
  const menuItem = menuElement?.item === undefined ? undefined : items.get(menuElement.item);
  /** The top of the menu where it is a sheet. */
  const menuHeader =
    menu === null || !phoneView
      ? undefined
      : menuItem
        ? { title: menuItem.name ?? `Item #${menuItem.id}`, detail: sync.name, image: thumbSrc(menuItem.thumbnailUrl) }
        : { title: menuElement?.name ?? sync.name, detail: menuElement ? sync.name : `Board · ${plural(shownCount, 'element')}` };

  const STATUS: Record<string, string> = { saved: 'Saved', saving: 'Saving…', dirty: 'Unsaved changes', error: 'Could not save, trying again', readonly: 'View only' };

  const drawerPanel = drawerShown && (
    <AddItemsPanel docked={docked} width={drawerWidth} onWidth={setDrawerWidth} onBoard={onBoardIds} onAdd={(list) => placeItems(list)} onClose={() => setDrawer(false)} />
  );
  const layersPanel = layersShown && (
    <LayersPanel docked={docked} doc={doc} items={items} selected={selected} editable={editable} onSelect={pickLayers} onRename={renameElement} onFlag={setLayerFlag} onMove={moveLayer} onClose={() => setLayers(false)} bottom={showMap && doc.elements.length > 0 ? 160 : 14} />
  );

  return (
    <div className={s.editor}>
      <header className={s.top}>
        <MenuButton />
        <Link to="/boards" className={s.crumb}>
          Boards
        </Link>
        <span className={s.slash} aria-hidden>
          /
        </span>
        <EditableText
          label="Board name"
          value={sync.name}
          disabled={!editable}
          className={s.name}
          onSave={async (next) => {
            if (!next) throw new Error('The name cannot be empty.');
            if (next.length > 128) throw new Error('The name is too long.');
            sync.rename(next);
          }}
        />
        <span className={cx(s.status, sync.status === 'error' && s.statusError)} role="status">
          {STATUS[phoneView && sync.status === 'saved' ? 'readonly' : sync.status]}
        </span>
        {phoneView && (
          <BarButton
            label="Board options"
            aria-haspopup="menu"
            onClick={() => {
              // what was held last is not what this menu is about
              setSelected(new Set());
              setMenu({ id: null, at: { x: 0, y: 0 } });
            }}
          >
            <MoreVertical size={22} strokeWidth={1.8} aria-hidden />
          </BarButton>
        )}
      </header>

      <div className={s.body}>
        {docked && drawerPanel}
        <div
          ref={wrap}
          className={s.stage}
          style={bgStyle}
          onPointerDownCapture={(e) => {
            // A click outside the text being typed only ends the typing (it must not also start something new).
            if (editingRef.current && (e.target as HTMLElement).tagName === 'CANVAS') {
              e.stopPropagation();
              e.preventDefault();
              (document.activeElement as HTMLElement | null)?.blur();
            }
          }}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            pointer.current = { x: e.clientX - r.left, y: e.clientY - r.top };
          }}
          onPointerLeave={() => (pointer.current = null)}
          onDragOver={(e) => {
            const types = e.dataTransfer.types;
            // Files are always claimed, or the browser would open the dropped file.
            if (!types.includes(ITEMS_TYPE) && !hasFiles(e.dataTransfer)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = editable ? 'copy' : 'none';
          }}
          onDrop={(e) => {
            const raw = e.dataTransfer.getData(ITEMS_TYPE);
            const files = !raw && hasFiles(e.dataTransfer);
            if (!raw && !files) return;
            e.preventDefault();
            if (!editable || !view) return;
            const r = e.currentTarget.getBoundingClientRect();
            const b = toBoard(view, { x: e.clientX - r.left, y: e.clientY - r.top });
            const at = { x: Math.round(b.x), y: Math.round(b.y) };
            if (raw) void placeIds(JSON.parse(raw) as number[], at);
            else void filesFromDrop(e.dataTransfer).then((dropped) => placeFiles(dropped.map((d) => d.file), at));
          }}
        >
          {view && size.w > 0 && (
            <BoardCanvas
              width={size.w}
              height={size.h}
              view={view}
              onView={setView}
              doc={shownDoc}
              items={items}
              selected={selected}
              panMode={tool === 'hand' || space}
              shift={shift}
              editable={editable}
              viewing={viewing}
              onOpen={(id) => items.has(doc.elements.find((e) => e.id === id)?.item ?? -1) && open(id)}
              tool={tool}
              style={style}
              hidden={hiddenIds}
              locked={flags.locked}
              onCreate={create}
              onErase={erase}
              onEditText={startEditing}
              onRenameFrame={(id) => editable && setRenaming(id)}
              onEnterGroup={(id) => setSelected(new Set([id]))}
              onPalette={onPalette}
              onPanStart={() => (spaceTap.current = false)}
              onSelect={select}
              onCommit={onCommit}
              onContext={(id, at) => {
                // with a drawing tool there is no menu: its settings are in the panel
                if (editable && DRAW_TOOLS.has(tool)) return;
                if (id !== null && flags.locked.has(id)) {
                  // to be unlocked, or (only looked at) opened like any other
                  if (!editable) select([id], 'set');
                  return setMenu({ id, at });
                }
                if (id === null) setSelected((p) => (p.size ? new Set() : p));
                setMenu({ id, at });
              }}
            />
          )}

          {!phoneView && (
            <div className={s.toolbar} role="toolbar" aria-label="Board tools" aria-orientation="vertical">
              <Tooltip label={withKey('Select', 'board.select')} align="right">
                <IconButton label="Select" nativeTitle={false} bare className={cx(tool === 'select' && s.toolOn)} aria-pressed={tool === 'select'} onClick={() => setTool('select')}>
                  <MousePointer2 size={17} aria-hidden />
                </IconButton>
              </Tooltip>
              <Tooltip label="Hand (H, or hold Space)" align="right">
                <IconButton label="Hand" nativeTitle={false} bare className={cx(tool === 'hand' && s.toolOn)} aria-pressed={tool === 'hand'} onClick={() => setTool('hand')}>
                  <Hand size={17} aria-hidden />
                </IconButton>
              </Tooltip>
              {editable && (
                <>
                  <span className={s.sep} />
                  {DRAWING_TOOLS.map(({ tool: t, also, label, key, icon: Icon }) => (
                    <Tooltip key={t} label={withKey(label, key)} align="right">
                      <IconButton
                        label={label}
                        nativeTitle={false}
                        bare
                        className={cx((tool === t || tool === also) && s.toolOn)}
                        aria-pressed={tool === t || tool === also}
                        onClick={() => {
                          setSticky(false);
                          setDrawer(false);
                          setTool(t);
                        }}
                        onDoubleClick={() => {
                          setSticky(true);
                          setTool(t);
                        }}
                      >
                        <Icon size={17} aria-hidden />
                      </IconButton>
                    </Tooltip>
                  ))}
                </>
              )}
              <span className={s.sep} />
              {editable && (
                <Tooltip label="Add items from the library" align="right">
                  <IconButton label="Add items" nativeTitle={false} bare className={cx(drawerShown && s.toolOn)} aria-pressed={drawerShown} onClick={toggleDrawer}>
                    <Plus size={17} aria-hidden />
                  </IconButton>
                </Tooltip>
              )}
              <Tooltip label={withKey('Layers', 'board.layers')} align="right">
                <IconButton label="Layers" nativeTitle={false} bare className={cx(layersShown && s.toolOn)} aria-pressed={layersShown} onClick={toggleLayers}>
                  <Layers size={17} aria-hidden />
                </IconButton>
              </Tooltip>
              <Tooltip label="Export (Ctrl Shift E)" align="right">
                <IconButton label="Export" nativeTitle={false} bare className={cx(exporting && s.toolOn)} aria-pressed={exporting} onClick={() => setExporting(true)}>
                  <ImageDown size={17} aria-hidden />
                </IconButton>
              </Tooltip>
            </div>
          )}

          {editable && DRAW_TOOLS.has(tool) && tool !== 'frame' && tool !== 'palette' && (
            <ToolPanel
              tool={tool}
              style={style}
              onStyle={setStyle}
              onTool={(t) => {
                setSticky(false);
                setTool(t);
              }}
              onClose={() => setTool('select')}
              boardColours={colourCtx.boardColours}
              pick={(at, initial, done) => setPicker({ at, initial, done })}
            />
          )}

          {!docked && layersPanel}
          {!docked && drawerPanel}

          {showMap && view && size.w > (touch ? 560 : 0) && doc.elements.length > 0 && (
            <div className={s.minimap}>
              <Minimap doc={minimapDoc} view={view} viewport={size} onView={setView} />
            </div>
          )}

          <div className={s.bottom}>
            <div className={s.bar}>
              {editable && (
                <>
                  <IconButton label="Undo (Ctrl Z)" bare size="sm" disabled={!canUndo(hist)} onClick={() => setHist(undo)}>
                    <Undo2 size={15} aria-hidden />
                  </IconButton>
                  <IconButton label="Redo (Ctrl Shift Z)" bare size="sm" disabled={!canRedo(hist)} onClick={() => setHist(redo)}>
                    <Redo2 size={15} aria-hidden />
                  </IconButton>
                  <span className={s.sepH} />
                </>
              )}
              {!phoneView && (
                <IconButton label="Zoom out (Ctrl −)" bare size="sm" onClick={() => view && zoomTo(stepZoom(view.scale, -1))}>
                  <Minus size={15} aria-hidden />
                </IconButton>
              )}
              <span className={s.zoom}>{view ? Math.round(view.scale * 100) : 100}%</span>
              {!phoneView && (
                <IconButton label="Zoom in (Ctrl =)" bare size="sm" onClick={() => view && zoomTo(stepZoom(view.scale, 1))}>
                  <Plus size={15} aria-hidden />
                </IconButton>
              )}
              <span className={s.sepH} />
              <IconButton label={withKey('Fit to screen', 'board.fit')} bare size="sm" onClick={() => fit()}>
                <Scan size={15} aria-hidden />
              </IconButton>
            </div>
            {/* a narrow board (panels open on a small window) leaves this room to the minimap */}
            {size.w >= 600 && (
              <span className={s.count}>
                {shownCount.toLocaleString('en-US')} {shownCount === 1 ? 'element' : 'elements'}
                {selected.size > 0 && !viewing && ` · ${selected.size} selected`}
              </span>
            )}
          </div>

          {renaming && view && editable && (() => {
            const f = doc.elements.find((e) => e.id === renaming && (e.type === 'frame' || e.type === 'palette'));
            if (!f) return null;
            // a frame's name sits above it; a palette's on its name row (or above the card while it has none)
            const offset = f.type === 'palette' && f.name ? (NAME_ROW * view.scale - 26) / 2 : -30;
            return (
              <FrameNameEditor
                key={f.id}
                el={f}
                view={view}
                offset={offset}
                label={f.type === 'palette' ? 'Palette name' : 'Frame name'}
                onDone={(name) => {
                  setRenaming(null);
                  if (name === null) return;
                  // a frame keeps a name; a palette without one hides its name row
                  if (f.type === 'palette' ? name !== (f.name ?? '') : name && name !== f.name) renameElement(f.id, name);
                }}
              />
            );
          })()}
          {editing && view && <TextEditor key={editing.el.id} el={editing.el} view={view} onDone={finishEditing} onLift={(dy) => setView((v) => v && { ...v, y: v.y - dy })} />}

          {doc.elements.length === 0 && !editing && (
            <div className={s.empty}>
              <strong>Empty board</strong>
              <span>{emptyText}</span>
            </div>
          )}
        </div>
        {docked && layersPanel}
      </div>

      {lightbox && (
        <Lightbox
          items={lightbox.items}
          startId={lightbox.start}
          hasMore={false}
          onLoadMore={() => {}}
          onClose={() => setLightbox(null)}
          onOpen={(p) => {
            setLightbox(null);
            nav(`/item/${p.id}`);
          }}
          onContextMenu={(e) => e.preventDefault()}
        />
      )}
      {exporting && <ExportDialog name={sync.name} doc={doc} items={items} selected={selected} frame={exportFrame ?? undefined} onClose={closeExport} />}
      {deleting && (
        <DeleteFrameDialog
          frames={deleting.filter((i) => doc.elements.find((e) => e.id === i)?.type === 'frame').length}
          onCancel={() => setDeleting(null)}
          onChoose={(withContents) => {
            removeIds(new Set(deleting), withContents);
            setDeleting(null);
          }}
        />
      )}
      {picker && (
        <div className={s.picker} style={{ left: Math.min(picker.at.x, window.innerWidth - 260), top: Math.min(picker.at.y, window.innerHeight - 320) }} onMouseDown={(e) => e.stopPropagation()}>
          <ColorPicker
            initial={picker.initial}
            onCancel={() => setPicker(null)}
            onPick={(hex) => {
              picker.done(hex);
              setPicker(null);
            }}
          />
        </div>
      )}
      {paletteEdit &&
        (() => {
          const el = doc.elements.find((e) => e.id === paletteEdit.id && e.type === 'palette');
          if (!el) return null;
          const colors = coloursOf(el);
          const adding = paletteEdit.band === null;
          const close = () => setPaletteEdit(null);
          return (
            <div className={s.picker} style={{ left: Math.max(8, Math.min(paletteEdit.at.x, window.innerWidth - 260)), top: Math.max(8, Math.min(paletteEdit.at.y, window.innerHeight - 400)) }} onMouseDown={(e) => e.stopPropagation()}>
              <ColorPicker
                key={`${el.id}:${paletteEdit.band}`}
                title={adding ? 'Add colour' : 'Change colour'}
                applyLabel={adding ? 'Add' : 'Apply'}
                cancelLabel="Cancel"
                eyedropper
                suggestions={colourCtx.boardColours}
                suggestionsLabel="From the board"
                initial={adding ? (colors[colors.length - 1] ?? null) : colors[paletteEdit.band!]}
                onCancel={close}
                onPick={(hex) => {
                  close();
                  patchPalette(el.id, (p) => (paletteEdit.band === null ? addColour(p, hex) : changeColour(p, paletteEdit.band, hex)));
                }}
              />
            </div>
          );
        })()}
      {menu && <ContextMenu label={menu.id === null ? "Board" : "Board element"} header={menuHeader} at={menu.at} items={menuItems(menu.id)} onClose={() => setMenu(null)} />}
    </div>
  );
}
