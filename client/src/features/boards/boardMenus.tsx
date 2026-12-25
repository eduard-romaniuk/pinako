import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalDistributeCenter, AlignStartHorizontal, AlignStartVertical, AlignVerticalDistributeCenter, LayoutGrid, Magnet, Ruler, PenLine, ArrowDownToLine, ArrowUpToLine, BoxSelect, ChevronDown, ChevronUp, ClipboardPaste, Copy, CopyPlus, ExternalLink, Expand, FlipHorizontal2, FlipVertical2, Grid3x3, Grip, Map as MapIcon, Maximize2, Scan, Square, SquareDashedMousePointer, Trash2, View as ViewIcon, ZoomIn, ZoomOut, Eye, EyeOff, Ghost, Group as GroupIcon, ImageDown, Lock, LockOpen, Pencil as PencilIcon, Ungroup, Palette as PaletteIcon, Search, Pipette, ArrowUp, ArrowDown, X, Hash, Shuffle, FileDown } from 'lucide-react';
import { type MenuItem } from '@/components/ui/ContextMenu';
import { toast } from '@/components/ui/Toast';
import { COLOR_FORMATS, formatColor } from '@/features/palette/colorFormats';
import { PALETTE_FORMATS, paletteBlob, saveBlob } from '@/features/palette/palette';
import { colorToken } from '@/features/search/query';
import { copyText } from '@/features/share/share';
import { bandAt, coloursOf, extractPalette, generateColours, moveColour, removeColour } from './palette';
import { storedElements } from './clipboard';
import { boundsOfAll, flipPatches, sharedOpacity, stepZoom, toBoard, type Arrange } from './doc';
import { alignDoc, distributeDoc, tidyDoc, unitsOf, type AlignHow } from './align';
import { fitFrame, hasContents } from './frames';
import { effectiveFlags, groupElements, groupOf, setFlag, showAll } from './groups';
import { sectionItems, selectionSections } from './styleMenu';
import type { BoardBackground, BoardDoc, BoardElement, BoardItem, View, Rect } from './types';
import { menuKey } from '@/lib/shortcuts';

const fail = (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error');
const copy = (text: string, done = `Copied ${text}`) => void copyText(text).then(() => toast(done), fail);
/** A palette's name as a file name. */
const paletteFile = (name: string | undefined) => (name ?? '').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'palette';

type Point = { x: number; y: number };

/** What the menus read and do: the editor's state and actions at the time the menu opens. */
export interface BoardMenuContext {
  editable: boolean;
  /** Only looked at, by touch: there is nothing to select. */
  viewing: boolean;
  /** On a phone, which has no minimap. */
  phoneView: boolean;
  doc: BoardDoc;
  items: ReadonlyMap<number, BoardItem>;
  view: View | null;
  selected: ReadonlySet<string>;
  selection: BoardElement[];
  flags: ReturnType<typeof effectiveFlags>;
  /** The open menu. */
  menu: { id: string | null; at: Point } | null;
  showMap: boolean;
  colourCtx: Parameters<typeof sectionItems>[1];
  nav: (to: string) => void;
  edit: (fn: (d: BoardDoc) => BoardDoc) => void;
  onCommit: (patches: Map<string, Partial<BoardElement>>) => void;
  setPreview: (preview: ReadonlyMap<string, Partial<BoardElement>> | null) => void;
  setSelected: (ids: ReadonlySet<string>) => void;
  setExporting: (on: boolean) => void;
  setExportFrame: (id: string | null) => void;
  setRenaming: (id: string | null) => void;
  setPaletteEdit: (edit: { id: string; band: number | null; at: Point } | null) => void;
  patchPalette: (id: string, fn: (el: BoardElement) => Partial<BoardElement> | null) => boolean;
  pasteSnippets: (snippets: ReturnType<typeof storedElements>, at: Point) => unknown;
  pasteSpot: (at?: Point) => Point;
  /** A screen point (the menu's) as a point in the stage. */
  menuPoint: (at: Point) => Point;
  selectableIds: () => string[];
  zoomTo: (scale: number) => void;
  fit: (area?: Rect | null) => void;
  toggleMap: () => void;
  startEditing: (id: string) => void;
  open: (id: string) => void;
  viewLarge: () => void;
  extractPalettes: (list: Omit<BoardElement, 'id'>[]) => void;
  groupSelected: () => void;
  ungroupSelected: () => void;
  copySelection: () => unknown;
  duplicateSelected: () => void;
  removeSelected: () => void;
  arrangeSelected: (how: Arrange) => void;
  toggleFlag: (flag: 'locked' | 'hidden') => void;
}

/** The flat menu of one palette; `band` is the colour that was right-clicked (null: the name or the edge). */
function paletteMenu(ctx: BoardMenuContext, el: BoardElement, band: number | null, at: { x: number; y: number }): MenuItem[] {
  const { editable, nav, patchPalette, setPaletteEdit, setRenaming, duplicateSelected, arrangeSelected, toggleFlag, removeSelected } = ctx;
  const colors = coloursOf(el);
  const list: MenuItem[] = [];
  const change = (fn: (p: BoardElement) => Partial<BoardElement> | null) => () => void patchPalette(el.id, fn);
  const c = band !== null ? colors[band] : undefined;
  if (band !== null && c) {
    COLOR_FORMATS.forEach((format) => {
      const text = formatColor(c, format);
      list.push({ label: `Copy ${text}`, aside: format, onSelect: () => copy(text) });
    });
    list.push({ label: 'Find items with this colour', icon: <Search size={15} aria-hidden />, separator: true, onSelect: () => nav(`/?${new URLSearchParams({ q: colorToken(c) })}`) });
    if (editable)
      list.push(
        { label: 'Change colour…', icon: <Pipette size={15} aria-hidden />, separator: true, onSelect: () => setPaletteEdit({ id: el.id, band, at }) },
        { label: 'Move up', icon: <ArrowUp size={15} aria-hidden />, disabled: band === 0, onSelect: change((p) => moveColour(p, band, -1)) },
        { label: 'Move down', icon: <ArrowDown size={15} aria-hidden />, disabled: band === colors.length - 1, onSelect: change((p) => moveColour(p, band, 1)) },
        { label: 'Remove colour', shortcut: 'Del', icon: <X size={15} aria-hidden />, disabled: colors.length <= 1, hint: 'A palette keeps at least one colour', onSelect: change((p) => removeColour(p, band)) },
      );
  }
  if (editable)
    list.push(
      { label: 'Rename', icon: <PencilIcon size={15} aria-hidden />, separator: list.length > 0, onSelect: () => setRenaming(el.id) },
      { label: 'Show codes', icon: <Hash size={15} aria-hidden />, toggled: el.codes !== false, onSelect: change((p) => ({ codes: p.codes === false ? undefined : false })) },
      // a new set with as many colours as before
      { label: 'Shuffle colours', icon: <Shuffle size={15} aria-hidden />, onSelect: change((p) => ({ colors: generateColours(Math.random, coloursOf(p).length) })) },
    );
  list.push({ label: 'Copy all as HEX', icon: <Copy size={15} aria-hidden />, separator: !editable && list.length > 0, onSelect: () => copy(colors.join('\n'), colors.length === 1 ? 'Copied 1 colour' : `Copied ${colors.length} colours`) });
  PALETTE_FORMATS.forEach(({ format }, i) =>
    list.push({ label: `Export as .${format}`, icon: <FileDown size={15} aria-hidden />, separator: i === 0, onSelect: () => saveBlob(paletteBlob(format, el.name || 'Palette', colors), `${paletteFile(el.name)}.${format}`) }),
  );
  if (editable)
    list.push(
      { label: 'Duplicate', shortcut: menuKey('board.duplicate'), icon: <CopyPlus size={15} aria-hidden />, separator: true, onSelect: duplicateSelected },
      { label: 'Bring to front', shortcut: menuKey('board.front'), icon: <ArrowUpToLine size={15} aria-hidden />, onSelect: () => arrangeSelected('front') },
      { label: 'Bring forward', shortcut: menuKey('board.forward'), icon: <ChevronUp size={15} aria-hidden />, onSelect: () => arrangeSelected('forward') },
      { label: 'Send backward', shortcut: menuKey('board.backward'), icon: <ChevronDown size={15} aria-hidden />, onSelect: () => arrangeSelected('backward') },
      { label: 'Send to back', shortcut: menuKey('board.back'), icon: <ArrowDownToLine size={15} aria-hidden />, onSelect: () => arrangeSelected('back') },
      { label: 'Lock', shortcut: menuKey('board.lock'), icon: <Lock size={15} aria-hidden />, onSelect: () => toggleFlag('locked') },
      { label: 'Remove palette', shortcut: band === null ? 'Del' : undefined, icon: <Trash2 size={15} aria-hidden />, onSelect: removeSelected },
    );
  return list;
}

/** The right-click menu of the board (`id` null) or of the selection that holds element `id`. */
export function boardMenuItems(ctx: BoardMenuContext, id: string | null): MenuItem[] {
  const { editable, viewing, phoneView, doc, items, view, selected, selection, flags, menu, showMap, colourCtx, edit, onCommit, setPreview, setSelected, setExporting, setExportFrame, setRenaming, pasteSnippets, pasteSpot, menuPoint, selectableIds, zoomTo, fit, toggleMap, startEditing, open, viewLarge, extractPalettes, groupSelected, ungroupSelected, copySelection, duplicateSelected, removeSelected, arrangeSelected, toggleFlag } = ctx;
  if (id === null) {
    const list: MenuItem[] = [];
    if (editable) {
      const bg = (value: BoardBackground, label: string, icon: React.ReactNode): MenuItem => ({
        label,
        icon,
        checked: doc.background === value,
        onSelect: () => edit((d) => ({ ...d, background: value })),
      });
      list.push(bg('dots', 'Dotted background', <Grip size={15} aria-hidden />), bg('grid', 'Grid background', <Grid3x3 size={15} aria-hidden />), bg('plain', 'Plain background', <Square size={15} aria-hidden />));
      list.push(
        { label: 'Snap to grid', icon: <Magnet size={15} aria-hidden />, separator: true, toggled: doc.snap, onSelect: () => edit((d) => ({ ...d, snap: !d.snap })) },
        { label: 'Alignment guides', icon: <Ruler size={15} aria-hidden />, toggled: doc.guides, onSelect: () => edit((d) => ({ ...d, guides: !d.guides })) },
      );
    }
    if (editable) {
      const clip = storedElements(null);
      list.push({
        label: 'Paste',
        shortcut: 'Ctrl V',
        icon: <ClipboardPaste size={15} aria-hidden />,
        separator: true,
        disabled: !clip.length,
        hint: clip.length ? undefined : 'Copy some items first',
        onSelect: () => void pasteSnippets(clip, pasteSpot(menu ? menuPoint(menu.at) : undefined)),
      });
    }
    // fingers zoom, so a phone's sheet has no View submenu
    if (phoneView) {
      list.push(
        { label: 'Fit to screen', icon: <Scan size={15} aria-hidden />, onSelect: () => fit() },
        { label: 'Actual size', icon: <Maximize2 size={15} aria-hidden />, onSelect: () => zoomTo(1) },
        { label: 'Export board…', icon: <ImageDown size={15} aria-hidden />, disabled: !doc.elements.length, separator: true, onSelect: () => setExporting(true) },
      );
      return list;
    }
    list.push(
      ...(viewing ? [] : [{ label: 'Select all', shortcut: 'Ctrl A', icon: <BoxSelect size={15} aria-hidden />, separator: list.length > 0, disabled: !doc.elements.length, onSelect: () => setSelected(new Set(selectableIds())) }]),
      ...(editable && flags.hidden.size ? [{ label: 'Show all hidden', icon: <Eye size={15} aria-hidden />, onSelect: () => edit(showAll) } as MenuItem] : []),
      { label: 'Export board…', shortcut: menuKey('board.export'), icon: <ImageDown size={15} aria-hidden />, disabled: !doc.elements.length, onSelect: () => setExporting(true) },
      {
        label: 'View',
        icon: <ViewIcon size={15} aria-hidden />,
        items: [
          { label: 'Zoom in', shortcut: 'Ctrl =', icon: <ZoomIn size={15} aria-hidden />, onSelect: () => view && zoomTo(stepZoom(view.scale, 1)) },
          { label: 'Zoom out', shortcut: 'Ctrl −', icon: <ZoomOut size={15} aria-hidden />, onSelect: () => view && zoomTo(stepZoom(view.scale, -1)) },
          { label: 'Actual size', shortcut: 'Ctrl 1', icon: <Maximize2 size={15} aria-hidden />, onSelect: () => zoomTo(1) },
          { label: 'Fit to screen', shortcut: menuKey('board.fit'), icon: <Scan size={15} aria-hidden />, onSelect: () => fit() },
          { label: 'Zoom to selection', shortcut: menuKey('board.zoomSelection'), icon: <SquareDashedMousePointer size={15} aria-hidden />, disabled: !selection.length, onSelect: () => fit(boundsOfAll(selection) ?? undefined) },
          { label: 'Minimap', icon: <MapIcon size={15} aria-hidden />, separator: true, toggled: showMap, onSelect: toggleMap },
        ],
      },
    );
    return list;
  }
  // a locked element has one entry: the way out
  if (editable && flags.locked.has(id)) return [{ label: 'Unlock', shortcut: menuKey('board.lock'), icon: <LockOpen size={15} aria-hidden />, onSelect: () => edit((d) => setFlag(d, new Set([id]), 'locked', false)) }];
  const el = doc.elements.find((e) => e.id === id);
  const info = el?.item !== undefined ? items.get(el.item) : undefined;
  const one = selection.length === 1;
  if (one && el?.type === 'palette' && menu) {
    return paletteMenu(ctx, el, view ? bandAt(el, toBoard(view, menuPoint(menu.at))) : null, menu.at);
  }
  const list: MenuItem[] = [];
  if (one && editable && el?.type === 'text') list.push({ label: 'Edit text', shortcut: 'Enter', icon: <PenLine size={15} aria-hidden />, onSelect: () => startEditing(id) });
  if (one && editable && el?.type === 'frame') list.push({ label: 'Rename', icon: <PencilIcon size={15} aria-hidden />, onSelect: () => setRenaming(id) });
  if (editable) {
    const sections = selectionSections(selection, onCommit, setPreview);
    sections.forEach((sec, i) => list.push(...sectionItems(sec, colourCtx, list.length === 0 && i === 0)));
  }
  if (one && el?.type === 'frame') {
    if (editable) list.push({ label: 'Fit to contents', icon: <Scan size={15} aria-hidden />, separator: list.length > 0, disabled: !hasContents(doc, new Set([el.id])), onSelect: () => edit((d) => fitFrame(d, el.id)) });
    list.push({ label: 'Export frame…', icon: <ImageDown size={15} aria-hidden />, separator: !editable && list.length > 0, onSelect: () => (setExportFrame(el.id), setExporting(true)) });
  }
  if (one && el?.item !== undefined) list.push({ label: 'Open item', shortcut: 'Enter', icon: <ExternalLink size={15} aria-hidden />, onSelect: () => open(id) });
  if (info?.previewUrl) list.push({ label: 'View large', shortcut: 'Space', icon: <Eye size={15} aria-hidden />, onSelect: viewLarge });
  if (editable) {
    if (one && info) list.push({ label: 'Original size', icon: <Expand size={15} aria-hidden />, onSelect: () => onCommit(new Map([[id, { w: info.canvasWidth, h: info.canvasHeight }]])) });
    const images = selection.filter((e) => e.type === 'item');
    if (images.length) {
      const made = images.map((e) => extractPalette(e, e.item === undefined ? undefined : items.get(e.item))).filter((p): p is Omit<BoardElement, 'id'> => !!p);
      list.push({ label: images.length > 1 ? 'Extract palettes' : 'Extract palette', icon: <PaletteIcon size={15} aria-hidden />, disabled: !made.length, hint: 'Colours not ready yet', onSelect: () => extractPalettes(made) });
    }
    const opacity = sharedOpacity(selection);
    const flippable = selection.some((e) => e.type !== 'arrow' && e.type !== 'frame' && e.type !== 'group' && e.type !== 'palette');
    if (flippable)
      list.push(
        { label: 'Flip horizontally', icon: <FlipVertical2 size={15} aria-hidden />, separator: list.length > 0, onSelect: () => onCommit(flipPatches(selection, 'x')) },
        { label: 'Flip vertically', icon: <FlipHorizontal2 size={15} aria-hidden />, onSelect: () => onCommit(flipPatches(selection, 'y')) },
      );
    list.push(
      {
        label: 'Opacity',
        icon: <Ghost size={15} aria-hidden />,
        slider: {
          value: Math.round((opacity ?? 1) * 100),
          min: 5,
          max: 100,
          step: 5,
          format: (v) => `${v} %`,
          onInput: (v) => setPreview(new Map(selection.map((e) => [e.id, { opacity: v / 100 }]))),
          onCommit: (v) => {
            setPreview(null);
            onCommit(new Map(selection.map((e) => [e.id, { opacity: v === 100 ? undefined : v / 100 }])));
          },
        },
      },
      { label: 'Bring to front', shortcut: menuKey('board.front'), icon: <ArrowUpToLine size={15} aria-hidden />, separator: true, onSelect: () => arrangeSelected('front') },
      { label: 'Bring forward', shortcut: menuKey('board.forward'), icon: <ChevronUp size={15} aria-hidden />, onSelect: () => arrangeSelected('forward') },
      { label: 'Send backward', shortcut: menuKey('board.backward'), icon: <ChevronDown size={15} aria-hidden />, onSelect: () => arrangeSelected('backward') },
      { label: 'Send to back', shortcut: menuKey('board.back'), icon: <ArrowDownToLine size={15} aria-hidden />, onSelect: () => arrangeSelected('back') },
    );
    const units = unitsOf(doc, selected, flags.locked);
    if (units.length > 1) {
      const run = (fn: (d: BoardDoc) => BoardDoc) => () => edit(fn);
      const align = (how: AlignHow) => run((d) => alignDoc(d, unitsOf(d, selected, flags.locked), how));
      list.push({
        label: 'Align',
        icon: <AlignStartVertical size={15} aria-hidden />,
        separator: true,
        items: [
          { label: 'Align left', icon: <AlignStartVertical size={15} aria-hidden />, onSelect: align('left') },
          { label: 'Align centre', icon: <AlignCenterVertical size={15} aria-hidden />, onSelect: align('center') },
          { label: 'Align right', icon: <AlignEndVertical size={15} aria-hidden />, onSelect: align('right') },
          { label: 'Align top', icon: <AlignStartHorizontal size={15} aria-hidden />, separator: true, onSelect: align('top') },
          { label: 'Align middle', icon: <AlignCenterHorizontal size={15} aria-hidden />, onSelect: align('middle') },
          { label: 'Align bottom', icon: <AlignEndHorizontal size={15} aria-hidden />, onSelect: align('bottom') },
          { label: 'Distribute horizontally', icon: <AlignHorizontalDistributeCenter size={15} aria-hidden />, separator: true, disabled: units.length < 3, hint: units.length < 3 ? 'Select three or more' : undefined, onSelect: run((d) => distributeDoc(d, unitsOf(d, selected, flags.locked), 'x')) },
          { label: 'Distribute vertically', icon: <AlignVerticalDistributeCenter size={15} aria-hidden />, disabled: units.length < 3, hint: units.length < 3 ? 'Select three or more' : undefined, onSelect: run((d) => distributeDoc(d, unitsOf(d, selected, flags.locked), 'y')) },
          { label: 'Tidy up', icon: <LayoutGrid size={15} aria-hidden />, separator: true, onSelect: run((d) => tidyDoc(d, unitsOf(d, selected, flags.locked))) },
        ],
      });
    }
    const loose = selection.filter((e) => e.type !== 'frame' && e.type !== 'group');
    if (loose.length > 1 && groupElements(doc, selected).group !== null) list.push({ label: 'Group', shortcut: menuKey('board.group'), icon: <GroupIcon size={15} aria-hidden />, separator: true, onSelect: groupSelected });
    if (selection.some((e) => groupOf(doc, e))) list.push({ label: 'Ungroup', shortcut: menuKey('board.ungroup'), icon: <Ungroup size={15} aria-hidden />, separator: !(loose.length > 1), onSelect: ungroupSelected });
    list.push(
      { label: selection.every((e) => e.locked) ? 'Unlock' : 'Lock', shortcut: menuKey('board.lock'), icon: selection.every((e) => e.locked) ? <LockOpen size={15} aria-hidden /> : <Lock size={15} aria-hidden />, separator: true, onSelect: () => toggleFlag('locked') },
      { label: 'Hide', shortcut: menuKey('board.hide'), icon: <EyeOff size={15} aria-hidden />, onSelect: () => toggleFlag('hidden') },
      { label: 'Copy', shortcut: 'Ctrl C', icon: <Copy size={15} aria-hidden />, separator: true, onSelect: () => copySelection() },
      { label: 'Duplicate', shortcut: menuKey('board.duplicate'), icon: <CopyPlus size={15} aria-hidden />, onSelect: duplicateSelected },
      { label: 'Export selection…', shortcut: menuKey('board.export'), icon: <ImageDown size={15} aria-hidden />, onSelect: () => setExporting(true) },
      { label: 'Remove from board', shortcut: 'Del', icon: <Trash2 size={15} aria-hidden />, separator: true, onSelect: removeSelected },
    );
  } else list.push({ label: 'Export selection…', shortcut: menuKey('board.export'), icon: <ImageDown size={15} aria-hidden />, separator: list.length > 0, onSelect: () => setExporting(true) });
  return list;
}
