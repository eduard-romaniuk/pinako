import { useRef, useState } from 'react';
import { useAccountPref } from '@/lib/accountPrefs';
import { commit, redo, undo } from '@/lib/history';
import {
  moveLabel,
  cleanRulerStyle,
  DEFAULT_RULER,
  DEFAULT_STROKE,
  restyle,
  STROKE_MAX,
  STROKE_MIN,
  addMark,
  clear,
  emptyHistory,
  defineUnit,
  isBlank,
  removeMark,
  toolForKey,
  type AnnotateTool,
  type Drawing,
  type History,
  type Mark,
  type RulerStyle,
} from './annotate';

/** What the annotate layer knows about the image under it, for the export. */
export interface AnnotateFrame {
  img: HTMLImageElement;
  /** The image's own size. */
  natural: { width: number; height: number };
  /** Its size on screen. */
  shown: { width: number; height: number };
}

/** The pen settings, remembered per browser. */
interface PenSettings {
  colour: string;
  /** Stroke width on screen, STROKE_MIN–STROKE_MAX px. */
  size: number;
}
const DEFAULT_PEN: PenSettings = { colour: '#e5484d', size: DEFAULT_STROKE };

function cleanPen(raw: unknown): PenSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof PenSettings, unknown>>;
  return {
    colour: typeof r.colour === 'string' && /^#[0-9a-f]{6}$/i.test(r.colour) ? r.colour : DEFAULT_PEN.colour,
    size: typeof r.size === 'number' && Number.isFinite(r.size) ? Math.min(STROKE_MAX, Math.max(STROKE_MIN, Math.round(r.size))) : DEFAULT_PEN.size,
  };
}

export interface Annotate {
  open: boolean;
  tool: AnnotateTool;
  setTool: (t: AnnotateTool) => void;
  colour: string;
  setColour: (c: string) => void;
  size: number;
  setSize: (px: number) => void;
  drawing: Drawing;
  canUndo: boolean;
  canRedo: boolean;
  blank: boolean;
  undo: () => void;
  redo: () => void;
  clear: () => void;
  add: (mark: Omit<Mark, 'id'>) => void;
  remove: (id: number) => void;
  /** Make a line the unit (it stays on the image), or clear the unit with null. */
  defineUnit: (line: Omit<Mark, 'id'> | null) => void;
  /** The settings new rulers get, per browser. */
  rulerDefaults: RulerStyle;
  setRulerDefaults: (patch: Partial<RulerStyle> | null) => void;
  /** Move a ruler's length label; `key` names the drag, so one drag is one undo step. */
  moveLabel: (id: number, offset: [number, number], key: string) => void;
  /** Change one ruler's own settings; null puts it back on the defaults. */
  restyle: (id: number, patch: Partial<RulerStyle> | null) => void;
  /** Wipe the drawing (a new pose). */
  reset: () => void;
  /** Set by the layer while it is on screen. */
  frame: React.MutableRefObject<AnnotateFrame | null>;
  /** A popover of the toolbar that Escape closes first. */
  menu: 'colour' | null;
  /** The ruler settings panel: of one ruler, or of the defaults; at a point in the window. */
  rulerPanel: { id: number | 'defaults'; x: number; y: number } | null;
  setRulerPanel: (p: { id: number | 'defaults'; x: number; y: number } | null) => void;
  setMenu: (m: 'colour' | null) => void;
}

/**
 * Annotating the current pose: the toolbar's state and the drawing with its
 * undo history. Drawings last only for the pose; the pen settings are kept
 * per browser. Opening and closing is up to the screen (it pauses the timer).
 */
export function useAnnotate(open: boolean): Annotate {
  const [tool, setTool] = useState<AnnotateTool>('pencil');
  const [stored, setStored] = useAccountPref<PenSettings>('practice.annotate', DEFAULT_PEN);
  const pen = cleanPen(stored);
  const [history, setHistory] = useState<History>(() => emptyHistory());
  const [menu, setMenu] = useState<'colour' | null>(null);
  const [rulerPanel, setRulerPanel] = useState<Annotate['rulerPanel']>(null);
  const nextId = useRef(1);
  const frame = useRef<AnnotateFrame | null>(null);
  const [storedRulers, setStoredRulers] = useAccountPref<RulerStyle>('practice.rulers', DEFAULT_RULER);
  const rulerDefaults = cleanRulerStyle(storedRulers);
  const change = (patch: Partial<PenSettings>) => setStored((prev) => ({ ...cleanPen(prev), ...patch }));
  const edit = (f: (d: Drawing) => Drawing) => setHistory((h) => commit(h, f(h.present)));

  return {
    open,
    tool,
    setTool,
    colour: pen.colour,
    setColour: (colour) => change({ colour }),
    size: pen.size,
    setSize: (size) => change({ size }),
    drawing: history.present,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    blank: isBlank(history.present),
    undo: () => setHistory(undo),
    redo: () => setHistory(redo),
    clear: () => edit(clear),
    add: (mark) => {
      const id = nextId.current++;
      edit((d) => addMark(d, { ...mark, id }));
    },
    remove: (id) => edit((d) => removeMark(d, id)),
    defineUnit: (line) => {
      const id = nextId.current++;
      edit((d) => defineUnit(d, line && { ...line, id }));
    },
    rulerDefaults,
    setRulerDefaults: (patch) => setStoredRulers((prev) => (patch === null ? DEFAULT_RULER : { ...cleanRulerStyle(prev), ...patch })),
    moveLabel: (id, offset, key) => setHistory((h) => commit(h, moveLabel(h.present, id, offset), key)),
    restyle: (id, patch) =>
      setHistory((h) => commit(h, restyle(h.present, id, patch), patch === null ? undefined : `style:${id}:${Object.keys(patch).join()}`)),
    reset: () => {
      setHistory(emptyHistory());
      setRulerPanel((p) => (p?.id === 'defaults' ? p : null));
    },
    frame,
    menu,
    setMenu,
    rulerPanel,
    setRulerPanel,
  };
}

/** Handle a key while annotating; true when it was one. Undo, redo and export are handled by the screen. */
export function annotateKey(a: Annotate, e: KeyboardEvent): boolean {
  if (!a.open) return false;
  const tool = toolForKey(e);
  if (!tool) return false;
  if (tool === 'protractor' && !a.drawing.unit) return true;
  a.setTool(tool);
  return true;
}
