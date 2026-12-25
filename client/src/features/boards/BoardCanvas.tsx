import Konva from 'konva';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { Circle, Group, Image as KImage, Layer, Line, Rect, Stage, Text, Transformer } from 'react-konva';
import { isTouch, useIsTouch } from '@/lib/device';
import { byFinger } from '@/lib/longPress';
import { mediaUrl } from '@/lib/media';
import { boundsOf, boundsOfAll, elementsIn, itemAt, toBoard, zoomAt } from './doc';
import { DRAWN_TYPES, themeInk } from './drawing';
import { FRAME_HEIGHT, FRAME_WIDTH, framesFirst } from './frames';
import { generateColours, newPalette } from './palette';
import { carried, groupOf } from './groups';
import { DrawnNode, nodeProps, type Handlers } from './nodes';
import { arrowFields, cornerBox, elementAt, inElement, liveArrows, moveArrow, pathsAt, resolveArrow, scalePoints, simplify, strokeBox } from './shapes';
import { fitText, MIN_TEXT_WIDTH, newTextSize } from './text';
import type { ToolStyle } from './toolStyle';
import { GRID, shownAngle, SNAP_DISTANCE, snapBox, type Guide } from './snapping';
import { pickSource } from './source';
import type { BoardDoc, BoardElement, BoardItem, Point, Rect as Box, View } from './types';
import { useBoardTouch } from './useBoardTouch';
import { useImage } from './useImage';

export type Tool = 'select' | 'hand' | 'text' | 'pen' | 'highlighter' | 'eraser' | 'shape' | 'arrow' | 'frame' | 'palette';
/** Tools that draw on the board instead of selecting. */
export const DRAW_TOOLS: ReadonlySet<Tool> = new Set(['text', 'pen', 'highlighter', 'eraser', 'shape', 'arrow', 'frame', 'palette']);

/** A new element the tools made; the editor gives it an id and puts it on the board. */
export type NewElement = Omit<BoardElement, 'id'>;

/** What is being drawn, before the mouse is released. */
type Draft =
  | { kind: 'stroke'; points: number[]; highlighter: boolean }
  | { kind: 'shape'; a: Point; b: Point; square: boolean }
  | { kind: 'arrow'; a: Point; b: Point; start: string | null; end: string | null }
  | { kind: 'box'; a: Point; b: Point };

export interface CanvasProps {
  width: number;
  height: number;
  view: View;
  onView: (view: View) => void;
  doc: BoardDoc;
  items: ReadonlyMap<number, BoardItem>;
  selected: ReadonlySet<string>;
  /** Pan with the left button (the Hand tool, or Space held). */
  panMode: boolean;
  /** Shift is held: rotation snaps to 15°. */
  shift: boolean;
  editable: boolean;
  /** Only looked at, by touch: one finger moves the board and a tap opens an item. */
  viewing: boolean;
  onOpen: (id: string) => void;
  /** A pan drag began (the Space key then doesn't open the lightbox). */
  onPanStart?: () => void;
  onSelect: (ids: string[], how: 'set' | 'toggle' | 'add') => void;
  /** Elements moved, resized or turned: id -> their new geometry. */
  onCommit: (patches: Map<string, Partial<BoardElement>>) => void;
  /** Right-click on an element, or on empty space (id null). */
  onContext: (id: string | null, at: { x: number; y: number }) => void;
  tool: Tool;
  /** How the next thing the tools draw looks. */
  style: ToolStyle;
  /** Elements not drawn here: hidden ones, and a text while its words are being edited. */
  hidden: ReadonlySet<string>;
  /** Elements that can't be selected or moved on the board. */
  locked: ReadonlySet<string>;
  /** A text, stroke, shape or arrow was drawn. */
  onCreate: (spec: NewElement) => void;
  /** The eraser touched these strokes. */
  onErase: (ids: string[]) => void;
  /** Double-click on a text. */
  onEditText: (id: string) => void;
  /** Double-click on a frame's outline or name. */
  onRenameFrame: (id: string) => void;
  /** Double-click on a member of a group: select just that one. */
  onEnterGroup: (id: string) => void;
  /** A palette's Add row was clicked, or the palette double-clicked; `at` is the pointer on screen. */
  onPalette: (id: string, at: { x: number; y: number }, how: 'add' | 'dbl') => void;
}

const round = (n: number) => Math.round(n * 100) / 100;
const SNAPS_15 = Array.from({ length: 24 }, (_, i) => i * 15);
const MIN_SIZE = 8;
// the selection colour (Darkroom ochre); the canvas can't read CSS variables
const ACCENT = '#d9a441';
const boxProps = (b: Box) => ({ x: b.x, y: b.y, width: b.w, height: b.h });

/** Two taps on the same thing this close together (ms) are a double tap. */
const DOUBLE_TAP = 350;

const ROTATER = 20;
const ROTATER_TOUCH = 28;
/** The turn handle is a round button with a turning arrow instead of a square. */
function styleAnchor(anchor: Konva.Rect) {
  const touch = isTouch();
  // A finger may land beside the handle it means.
  if (touch) anchor.hitStrokeWidth(20);
  if (!anchor.hasName('rotater')) return;
  const size = touch ? ROTATER_TOUCH : ROTATER;
  anchor.setAttrs({ width: size, height: size, offsetX: size / 2, offsetY: size / 2 });
  anchor.sceneFunc((ctx, shape) => {
    const c = size / 2;
    ctx.beginPath();
    ctx.arc(c, c, c, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fillStrokeShape(shape);
    // a three-quarter circle with an arrow head at its end
    const r = 5;
    const end = -Math.PI / 2;
    ctx.beginPath();
    ctx.arc(c, c, r, end + Math.PI * 0.5, end + Math.PI * 2);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = ACCENT;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(c - 3, c - r - 2.6);
    ctx.lineTo(c + 0.6, c - r);
    ctx.lineTo(c - 2.4, c - r + 3);
    ctx.lineJoin = 'round';
    ctx.stroke();
  });
}

const dpr = () => (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);

const ItemNode = memo(function ItemNode({ el, info, pxScale, draggable, locked, handlers }: { el: BoardElement; info: BoardItem | undefined; pxScale: number; draggable: boolean; locked: boolean; handlers: Handlers }) {
  const url = info ? pickSource(info, Math.max(el.w, el.h) * pxScale) : null;
  const img = useImage(url ? mediaUrl(url) : null);
  // a locked item takes no clicks: they go to what is behind it
  const common = { ...nodeProps(el, draggable && !locked, handlers), listening: !locked };
  if (img) return <KImage {...common} image={img} perfectDrawEnabled={false} />;
  // Not loaded yet, no picture to show, or the item is gone.
  return (
    <>
      <Rect {...common} fill="#1e1e1e" stroke="#3a3a3a" strokeWidth={1} strokeScaleEnabled={false} dash={info ? undefined : [8, 6]} />
      <Text x={el.x} y={el.y} rotation={el.rotation} width={el.w} height={el.h} align="center" verticalAlign="middle" fontSize={14} fill="#8f8f8c" listening={false} text={!info ? 'Item deleted' : url ? '' : 'No preview'} />
    </>
  );
});

/** A dashed outline around an element: what an arrow end would stick to. */
function AttachMark({ el, scale }: { el: BoardElement; scale: number }) {
  return (
    <Group x={el.x} y={el.y} rotation={el.rotation} listening={false}>
      <Rect width={el.w} height={el.h} stroke={ACCENT} strokeWidth={2 / scale} dash={[6 / scale, 4 / scale]} />
    </Group>
  );
}

const CURSOR: Partial<Record<Tool, string>> = { text: 'text', pen: 'crosshair', highlighter: 'crosshair', eraser: 'crosshair', shape: 'crosshair', arrow: 'crosshair', palette: 'crosshair' };

/** The board drawn with Konva: items, selection handles, panning, zooming and box select. */
export function BoardCanvas(props: CanvasProps) {
  const { width, height, view, doc, items, selected, panMode, shift, editable, tool, hidden, locked } = props;
  const stage = useRef<Konva.Stage>(null);
  const transformer = useRef<Konva.Transformer>(null);
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [erasing, setErasing] = useState<ReadonlySet<string> | null>(null);
  // An arrow end being dragged: where it is and what it would stick to.
  const [endDrag, setEndDrag] = useState<{ id: string; which: 'a' | 'b'; p: Point; target: string | null } | null>(null);
  const [offsets, setOffsets] = useState<ReadonlyMap<string, Point> | null>(null);
  // Texts being resized: drawn with their new width (rewrapped) while the handles move.
  const [resizing, setResizing] = useState<ReadonlyMap<string, Partial<BoardElement>> | null>(null);
  // A locked element under the pointer: shows a small lock.
  const [lockAt, setLockAt] = useState<{ x: number; y: number } | null>(null);
  const live = useRef(props);
  live.current = props;
  // box: around what is dragged, where it started; others: what it can line up with
  const drag = useRef<{ start: Map<string, { x: number; y: number }>; from: { x: number; y: number }; extra: string[]; box: Box | null; others: Box[] } | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  // The angle shown next to the pointer while turning.
  const [turning, setTurning] = useState<{ x: number; y: number; angle: number } | null>(null);
  const ink = useMemo(() => themeInk(), []);
  const touch = useIsTouch();
  /** Drops what the press that is down has begun, without a trace. */
  const abort = useRef<(() => void) | null>(null);
  /** A finger's drag or resize is being taken back, so its end changes nothing. */
  const dropped = useRef(false);

  const pxScale = view.scale * dpr();
  const margin = 300 / view.scale;
  const selecting = tool === 'select';

  // Only what is on screen (and what is selected) is drawn, so a big board stays light.
  const visible = useMemo(() => {
    const area = { x: -view.x / view.scale - margin, y: -view.y / view.scale - margin, w: width / view.scale + 2 * margin, h: height / view.scale + 2 * margin };
    const inView = new Set(elementsIn(doc, area));
    return framesFirst(doc.elements.filter((e) => !hidden.has(e.id) && (inView.has(e.id) || selected.has(e.id))));
  }, [doc, view.x, view.y, view.scale, width, height, margin, selected, hidden]);

  const byId = useMemo(() => new Map(doc.elements.map((e) => [e.id, e])), [doc.elements]);
  const hasAttached = useMemo(() => doc.elements.some((e) => e.type === 'arrow' && (e.start || e.end)), [doc.elements]);
  // Arrows follow the elements while those are dragged.
  const following = useMemo(() => (offsets && hasAttached ? liveArrows(doc.elements, offsets) : null), [offsets, hasAttached, doc.elements]);

  // The one selected arrow gets handles on its ends instead of a box.
  const handled = useMemo(() => {
    if (!editable || !selecting || selected.size !== 1) return null;
    const e = byId.get([...selected][0]!);
    return e?.type === 'arrow' ? e : null;
  }, [editable, selecting, selected, byId]);

  // The arrow with the end being dragged applied.
  const draggedEnd = useMemo(() => {
    if (!endDrag) return null;
    const a = byId.get(endDrag.id);
    if (!a) return null;
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = a.points ?? [];
    const next: BoardElement = {
      ...a,
      points: endDrag.which === 'a' ? [endDrag.p.x, endDrag.p.y, x2, y2] : [x1, y1, endDrag.p.x, endDrag.p.y],
      ...(endDrag.which === 'a' ? { start: endDrag.target ?? undefined } : { end: endDrag.target ?? undefined }),
    };
    const r = resolveArrow(next, (id) => (id === a.id ? undefined : byId.get(id)));
    return { ...next, ...arrowFields(r.a, r.b), start: r.start, end: r.end };
  }, [endDrag, byId]);

  // The handles follow the selected nodes.
  useLayoutEffect(() => {
    const tr = transformer.current;
    const st = stage.current;
    if (!tr || !st) return;
    const nodes =
      editable && selecting
        ? [...selected].filter((id) => byId.get(id)?.type !== 'arrow' && !hidden.has(id) && !locked.has(id)).map((id) => st.findOne('#' + id)).filter((n): n is Konva.Node => !!n)
        : [];
    tr.nodes(nodes);
    tr.getLayer()?.batchDraw();
  }, [selected, visible, editable, selecting, byId, hidden, locked]);

  // A single text is stretched sideways only, a shape any way; the rest keep their proportions.
  const only = selected.size === 1 ? byId.get([...selected][0]!) : undefined;
  const free = only && (only.type === 'text' || only.type === 'shape' || only.type === 'frame' || only.type === 'palette');
  // a frame stays upright
  const upright = useMemo(() => [...selected].some((id) => byId.get(id)?.type === 'frame'), [selected, byId]);
  const anchors = only?.type === 'text' ? ['middle-left', 'middle-right'] : free ? ['top-left', 'top-center', 'top-right', 'middle-left', 'middle-right', 'bottom-left', 'bottom-center', 'bottom-right'] : ['top-left', 'top-right', 'bottom-left', 'bottom-right'];

  // Wheel zooms toward the cursor. A native listener: React's wheel events can't be cancelled.
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      // A pinch on a touchpad arrives as ctrl + wheel with small deltas.
      const factor = Math.exp((-d * (e.ctrlKey ? 0.01 : 0.0015)));
      const v = live.current.view;
      live.current.onView(zoomAt(v, { x: e.clientX - r.left, y: e.clientY - r.top }, v.scale * factor));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const local = (e: { clientX: number; clientY: number }) => {
    const r = host.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  /** Follow the pointer from a press until it is released, in board coordinates. */
  const track = (e: React.PointerEvent, move: (p: Point, ev: PointerEvent) => void, up: (p: Point, ev: PointerEvent) => void) => {
    const el = host.current!;
    el.setPointerCapture(e.pointerId);
    const at = (ev: { clientX: number; clientY: number }) => toBoard(live.current.view, local(ev));
    const done = () => {
      abort.current = null;
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onCancel);
    };
    const onMove = (m: PointerEvent) => move(at(m), m);
    const onUp = (m: PointerEvent) => {
      done();
      up(at(m), m);
    };
    const onCancel = () => {
      done();
      setDraft(null);
      setErasing(null);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onCancel);
    abort.current = onCancel;
    return at(e.nativeEvent);
  };

  /** The front-most locked element at a point on screen (a frame is left out: its whole area would count). */
  const lockedAt = (screen: Point): BoardElement | null => {
    const { doc: d, locked: fixed, hidden: gone, view: v } = live.current;
    if (!fixed.size) return null;
    const p = toBoard(v, screen);
    for (let i = d.elements.length - 1; i >= 0; i--) {
      const e = d.elements[i]!;
      if (fixed.has(e.id) && !gone.has(e.id) && e.type !== 'frame' && e.type !== 'group' && e.type !== 'arrow' && inElement(e, p, 3 / v.scale)) return e;
    }
    return null;
  };

  /** A press with one of the drawing tools. */
  const startDraw = (e: React.PointerEvent) => {
    e.preventDefault();
    const { tool: t, style, onCreate, onErase } = live.current;
    const elements = () => live.current.doc.elements;
    const scale = () => live.current.view.scale;

    if (t === 'pen' || t === 'highlighter') {
      const st = t === 'pen' ? style.pen : style.highlighter;
      const highlighter = t === 'highlighter';
      let pts: number[] = [];
      const first = track(
        e,
        (p) => {
          const n = pts.length;
          if (Math.hypot(p.x - pts[n - 2]!, p.y - pts[n - 1]!) < 1.2 / scale()) return;
          pts = [...pts, p.x, p.y];
          setDraft({ kind: 'stroke', points: pts, highlighter });
        },
        () => {
          setDraft(null);
          // Long strokes are thinned out so the board stays light.
          const thin = simplify(pts, 0.8 / scale());
          onCreate({ type: 'path', ...strokeBox(thin), color: st.color ?? undefined, thickness: st.thickness, highlighter: highlighter || undefined, opacity: st.opacity < 1 ? st.opacity : undefined });
        },
      );
      pts = [first.x, first.y];
      setDraft({ kind: 'stroke', points: pts, highlighter });
    } else if (t === 'eraser') {
      const hits = new Set<string>();
      const touch = (p: Point) => {
        let added = false;
        for (const id of pathsAt(elements(), p, 4 / scale())) if (!hits.has(id)) added = !!hits.add(id);
        if (added) setErasing(new Set(hits));
      };
      touch(track(e, touch, () => {
        setErasing(null);
        if (hits.size) onErase([...hits]);
      }));
    } else if (t === 'shape') {
      const st = style.shape;
      const a = track(
        e,
        (p, ev) => setDraft({ kind: 'shape', a, b: p, square: ev.shiftKey }),
        (p, ev) => {
          setDraft(null);
          let box = cornerBox(a, p, ev.shiftKey);
          // a click without a drag: a default size, centred on the click
          if (box.w * scale() < 4 && box.h * scale() < 4) box = { x: a.x - 100, y: a.y - 70, w: 200, h: 140 };
          onCreate({ type: 'shape', x: round(box.x), y: round(box.y), w: Math.max(2, round(box.w)), h: Math.max(2, round(box.h)), rotation: 0, shape: st.shape, fill: st.fill ?? undefined, color: st.color ?? undefined, thickness: st.thickness, opacity: st.opacity < 1 ? st.opacity : undefined });
        },
      );
    } else if (t === 'arrow') {
      const st = style.arrow;
      const start = elementAt(elements(), toBoard(live.current.view, local(e)));
      const a = toBoard(live.current.view, local(e));
      const endAt = (p: Point) => {
        const id = elementAt(elements(), p);
        return id === start ? null : id;
      };
      track(
        e,
        (p) => setDraft({ kind: 'arrow', a, b: p, start, end: endAt(p) }),
        (p) => {
          setDraft(null);
          if (Math.hypot(p.x - a.x, p.y - a.y) * scale() < 8) return;
          onCreate({ type: 'arrow', ...arrowFields(a, p), start: start ?? undefined, end: endAt(p) ?? undefined, heads: st.heads, color: st.color ?? undefined, thickness: st.thickness, opacity: st.opacity < 1 ? st.opacity : undefined });
        },
      );
    } else if (t === 'frame') {
      const a = toBoard(live.current.view, local(e));
      track(
        e,
        (p) => setDraft({ kind: 'box', a, b: p }),
        (p) => {
          setDraft(null);
          const box = cornerBox(a, p, false);
          const click = box.w * scale() < 6 && box.h * scale() < 6;
          onCreate(click ? { type: 'frame', x: round(a.x), y: round(a.y), w: FRAME_WIDTH, h: FRAME_HEIGHT, rotation: 0 } : { type: 'frame', x: round(box.x), y: round(box.y), w: Math.max(40, round(box.w)), h: Math.max(40, round(box.h)), rotation: 0 });
        },
      );
    } else if (t === 'palette') {
      const a = toBoard(live.current.view, local(e));
      track(
        e,
        () => {},
        () => onCreate(newPalette(a, generateColours(), 'Palette')),
      );
    } else if (t === 'text') {
      const a = toBoard(live.current.view, local(e));
      track(
        e,
        (p) => setDraft({ kind: 'box', a, b: p }),
        (p) => {
          setDraft(null);
          const box = cornerBox(a, p, false);
          const click = box.w * scale() < 6 && box.h * scale() < 6;
          const st = style.text;
          const base = { type: 'text' as const, text: '', font: st.font, size: newTextSize(st.size, scale()), bold: st.bold || undefined, italic: st.italic || undefined, align: st.align, color: st.color ?? undefined, background: st.background ?? undefined, opacity: st.opacity < 1 ? st.opacity : undefined, rotation: 0 };
          // a click makes a text as wide as its words; a drag sets the width it wraps at
          onCreate(click ? { ...base, x: round(a.x), y: round(a.y), w: MIN_TEXT_WIDTH, h: 0, auto: true } : { ...base, x: round(box.x), y: round(box.y), w: Math.max(MIN_TEXT_WIDTH, round(box.w)), h: 0 });
        },
      );
    }
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const wantPan = e.button === 1 || (e.button === 0 && panMode);
    if (wantPan) {
      e.preventDefault();
      live.current.onPanStart?.();
      const el = host.current!;
      el.setPointerCapture(e.pointerId);
      setPanning(true);
      let last = { x: e.clientX, y: e.clientY };
      const move = (m: PointerEvent) => {
        const v = live.current.view;
        live.current.onView({ ...v, x: v.x + m.clientX - last.x, y: v.y + m.clientY - last.y });
        last = { x: m.clientX, y: m.clientY };
      };
      const up = () => {
        setPanning(false);
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      return;
    }
    if (e.button !== 0) return;
    if (editable && DRAW_TOOLS.has(live.current.tool)) {
      startDraw(e);
      return;
    }
    const p = local(e);
    const hit = stage.current?.getIntersection(p);
    if (hit) {
      // on an element: its own handlers take it, but those for a press only hear the mouse
      const id = touch && e.pointerType !== 'mouse' ? elementOf(hit) : null;
      if (id && !live.current.selected.has(id)) live.current.onSelect([id], 'set');
      return;
    }
    // Empty space: drag a box over the elements to select them.
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    const el = host.current!;
    el.setPointerCapture(e.pointerId);
    setMarquee({ x1: p.x, y1: p.y, x2: p.x, y2: p.y });
    let end = p;
    const move = (m: PointerEvent) => {
      end = local(m);
      setMarquee({ x1: p.x, y1: p.y, x2: end.x, y2: end.y });
    };
    const done = () => {
      abort.current = null;
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      setMarquee(null);
    };
    const up = () => {
      done();
      const v = live.current.view;
      if (Math.abs(end.x - p.x) < 4 && Math.abs(end.y - p.y) < 4) {
        if (!additive) live.current.onSelect([], 'set');
        return;
      }
      const a = toBoard(v, { x: Math.min(p.x, end.x), y: Math.min(p.y, end.y) });
      const b = toBoard(v, { x: Math.max(p.x, end.x), y: Math.max(p.y, end.y) });
      const area: Box = { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
      const { doc: d, hidden: gone, locked: fixed } = live.current;
      // a frame is only caught when the box holds all of it; hidden and locked elements are never caught
      const holds = (b: Box) => b.x >= area.x && b.y >= area.y && b.x + b.w <= area.x + area.w && b.y + b.h <= area.y + area.h;
      const caught = elementsIn(d, area).filter((id) => {
        const e = d.elements.find((x) => x.id === id)!;
        if (gone.has(id) || fixed.has(id) || e.type === 'group') return false;
        return e.type !== 'frame' || holds(boundsOf(e));
      });
      live.current.onSelect(caught, additive ? 'add' : 'set');
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    abort.current = done;
  };

  /** The element a Konva shape is (part of); null for the handles. */
  const elementOf = (shape: Konva.Node): string | null => {
    for (let n: Konva.Node | null = shape; n; n = n.getParent()) if (n.id()) return n.id();
    return null;
  };

  // What a finger may have to put back: what was selected, and the nodes being resized.
  const before = useRef<{ selected: string[]; nodes: Map<Konva.Node, object> }>({ selected: [], nodes: new Map() });
  const lastTap = useRef<{ id: string; t: number } | null>(null);
  useBoardTouch(host, {
    enabled: touch,
    view,
    onView: props.onView,
    pan: panMode || props.viewing,
    onStart: () => {
      before.current = { selected: [...live.current.selected], nodes: new Map() };
    },
    onCancel: (why) => {
      abort.current?.();
      dropped.current = true;
      for (const { node } of [...Konva.DD._dragElements.values()]) if (node.getStage() === stage.current) node.stopDrag();
      if (transformer.current?.isTransforming()) transformer.current.stopTransform();
      dropped.current = false;
      lastTap.current = null;
      if (why === 'pinch' && selecting) live.current.onSelect(before.current.selected, 'set');
    },
    holds: () => !DRAW_TOOLS.has(tool),
    onTap: (at, e) => {
      if (props.viewing) {
        const item = itemAt(doc.elements, hidden, toBoard(view, at));
        if (item) live.current.onOpen(item.id);
        return;
      }
      const shape = selecting ? stage.current?.getIntersection(at) : null;
      const id = shape && elementOf(shape);
      const last = lastTap.current;
      lastTap.current = null;
      if (!shape || !id) return;
      const where = { x: e.clientX, y: e.clientY };
      if (shape.findAncestor('.paletteAdd')) return live.current.onPalette(id, where, 'add');
      if (last?.id === id && e.timeStamp - last.t < DOUBLE_TAP) return openInside(id, where);
      lastTap.current = { id, t: e.timeStamp };
      if (selected.size > 1) live.current.onSelect([id], 'set');
    },
  });

  // A finger is never quite still, so it has to go a bit further before it drags.
  useEffect(() => {
    if (!touch) return;
    const was = Konva.dragDistance;
    Konva.dragDistance = 8;
    return () => {
      Konva.dragDistance = was;
    };
  }, [touch]);

  const onDown = useCallback((id: string, e: Konva.KonvaEventObject<MouseEvent>) => {
    if (e.evt.button !== 0 || live.current.tool !== 'select') return;
    const { selected: sel, onSelect } = live.current;
    const additive = e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey;
    // Press on something not selected: select it now so it can be dragged at once.
    if (!sel.has(id) && !additive) onSelect([id], 'set');
  }, []);
  const onClick = useCallback((id: string, e: Konva.KonvaEventObject<MouseEvent>) => {
    if (e.evt.button !== 0 || live.current.tool !== 'select') return;
    const { selected: sel, onSelect } = live.current;
    if (e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey) onSelect([id], 'toggle');
    else if (sel.size > 1) onSelect([id], 'set');
  }, []);
  /** A double click or double tap on an element: edit its words, rename it, or pick it out of its group. */
  const openInside = useCallback((id: string, at: { x: number; y: number }) => {
    const { doc: d, editable: can, tool: t, onEditText } = live.current;
    if (!can || t !== 'select') return;
    const el = d.elements.find((x) => x.id === id);
    if (!el) return;
    if (el.type === 'text') onEditText(id);
    else if (el.type === 'frame') live.current.onRenameFrame(id);
    else if (el.type === 'palette') live.current.onPalette(id, at, 'dbl');
    else if (groupOf(d, el)) live.current.onEnterGroup(id);
  }, []);
  const onDblClick = useCallback(
    (id: string, e: Konva.KonvaEventObject<MouseEvent>) => {
      if (e.evt.button === 0) openInside(id, { x: e.evt.clientX, y: e.evt.clientY });
    },
    [openInside],
  );
  const onContext = useCallback((id: string, e: Konva.KonvaEventObject<PointerEvent>) => {
    e.evt.preventDefault();
    const { selected: sel, onSelect, tool: t } = live.current;
    if (byFinger() && DRAW_TOOLS.has(t)) return;
    // With a drawing tool the menu is the tool's own, wherever you click.
    if (t !== 'select') return live.current.onContext(null, { x: e.evt.clientX, y: e.evt.clientY });
    if (!sel.has(id)) onSelect([id], 'set');
    live.current.onContext(id, { x: e.evt.clientX, y: e.evt.clientY });
  }, []);

  // Dragging one selected element moves all of them.
  const onDragStart = useCallback((id: string) => {
    const st = stage.current;
    if (!st) return;
    const { selected: sel } = live.current;
    const ids = sel.has(id) ? [...sel] : [id];
    // a frame takes what is inside it along
    const all = carried(live.current.doc, new Set(ids));
    const start = new Map<string, { x: number; y: number }>();
    const extra: string[] = [];
    for (const i of all) {
      const n = st.findOne('#' + i);
      if (n) start.set(i, { x: n.x(), y: n.y() });
      else extra.push(i); // off screen: moved by the same distance when released
    }
    const { doc: d, hidden: gone, view: v, width: vw, height: vh } = live.current;
    const box = boundsOfAll(d.elements.filter((e) => all.has(e.id) && e.type !== 'group'));
    // only what is on screen counts for the guides
    const area = { x: -v.x / v.scale, y: -v.y / v.scale, w: vw / v.scale, h: vh / v.scale };
    const near = new Set(elementsIn(d, area));
    const others = d.elements.filter((e) => near.has(e.id) && !all.has(e.id) && !gone.has(e.id) && e.type !== 'group' && e.type !== 'arrow').map(boundsOf);
    drag.current = { start, from: start.get(id) ?? { x: 0, y: 0 }, extra, box, others };
  }, []);
  const onDragMove = useCallback((id: string, node: Konva.Node, free: boolean) => {
    const d = drag.current;
    const st = stage.current;
    if (!d || !st) return;
    let dx = node.x() - d.from.x;
    let dy = node.y() - d.from.y;
    const { doc: doc0, view: v } = live.current;
    if (d.box && !free && (doc0.snap || doc0.guides)) {
      const r = snapBox({ ...d.box, x: d.box.x + dx, y: d.box.y + dy }, d.others, { grid: doc0.snap ? GRID : null, guides: doc0.guides, threshold: SNAP_DISTANCE / v.scale });
      dx += r.dx;
      dy += r.dy;
      node.position({ x: d.from.x + dx, y: d.from.y + dy });
      setGuides((g) => (g.length || r.guides.length ? r.guides : g));
    } else setGuides((g) => (g.length ? [] : g));
    for (const [i, p] of d.start) if (i !== id) st.findOne('#' + i)?.position({ x: p.x + dx, y: p.y + dy });
    if (live.current.doc.elements.some((e) => e.type === 'arrow' && (e.start || e.end))) setOffsets(new Map([...d.start.keys()].map((i) => [i, { x: dx, y: dy }])));
  }, []);
  const onDragEnd = useCallback((id: string) => {
    const d = drag.current;
    const st = stage.current;
    drag.current = null;
    setOffsets(null);
    setGuides((g) => (g.length ? [] : g));
    if (!d || !st) return;
    if (dropped.current) {
      for (const [i, p] of d.start) st.findOne('#' + i)?.position(p);
      return;
    }
    const els = new Map(live.current.doc.elements.map((e) => [e.id, e]));
    const moving = new Set([...d.start.keys(), ...d.extra]);
    const grabbed = st.findOne('#' + id);
    const gx = grabbed ? grabbed.x() - d.from.x : 0;
    const gy = grabbed ? grabbed.y() - d.from.y : 0;
    const lookup = (i: string) => {
      const t = els.get(i);
      return t && t.type !== 'arrow' ? t : undefined;
    };
    const patches = new Map<string, Partial<BoardElement>>();
    for (const i of moving) {
      const n = st.findOne('#' + i);
      const el = els.get(i);
      if (!n || !el) continue;
      if (el.type === 'arrow') {
        // the arrow's group sits at the origin: how far it moved is how far the arrow moved
        const dx = n.x();
        const dy = n.y();
        n.position({ x: 0, y: 0 });
        patches.set(i, moveArrow(el, { x: dx, y: dy }, moving, lookup));
      } else patches.set(i, { x: round(n.x()), y: round(n.y()) });
    }
    for (const i of d.extra) {
      const el = els.get(i);
      if (!el) continue;
      if (el.type === 'arrow') patches.set(i, moveArrow(el, { x: gx, y: gy }, moving, lookup));
      else patches.set(i, { x: round(el.x + gx), y: round(el.y + gy) });
    }
    if (patches.size) live.current.onCommit(patches);
  }, []);

  const onPaletteAdd = useCallback((id: string, e: Konva.KonvaEventObject<MouseEvent>) => {
    if (live.current.tool !== 'select') return;
    live.current.onPalette(id, { x: e.evt.clientX, y: e.evt.clientY }, 'add');
  }, []);
  const handlers: Handlers = useMemo(() => ({ onDown, onClick, onDblClick, onDragStart, onDragMove, onDragEnd, onContext, onPaletteAdd }), [onDown, onClick, onDblClick, onDragStart, onDragMove, onDragEnd, onContext, onPaletteAdd]);

  /** A palette's node at another size: its card, and the Add row under it. */
  const sizePalette = (n: Konva.Node, w: number, h: number) => {
    // the handles follow the card's own box
    (n as Konva.Container).findOne('.paletteCard')?.size({ width: w, height: h });
    // the Add row stays under the card and as wide as it
    const add = (n as Konva.Container).findOne<Konva.Group>('.paletteAdd');
    if (add) {
      add.y(h);
      for (const part of add.getChildren()) part.width(w);
    }
  };

  const onTransformStart = () => {
    const nodes = transformer.current?.nodes() ?? [];
    before.current.nodes = new Map(nodes.map((n) => [n, { x: n.x(), y: n.y(), width: n.width(), height: n.height(), scaleX: n.scaleX(), scaleY: n.scaleY(), rotation: n.rotation() }]));
  };

  const onTransform = () => {
    const tr = transformer.current;
    if (!tr) return;
    // A palette is redrawn at its new size instead of being stretched, so its text keeps its shape.
    let texts: Map<string, Partial<BoardElement>> | null = null;
    for (const n of tr.nodes()) {
      const el = byId.get(n.id());
      if (el?.type === 'text') {
        // a text rewraps at its new width (only the side handles are offered)
        const width = Math.max(MIN_TEXT_WIDTH, n.width() * Math.abs(n.scaleX()));
        n.scaleX(n.scaleX() < 0 ? -1 : 1);
        n.scaleY(n.scaleY() < 0 ? -1 : 1);
        (texts ??= new Map()).set(n.id(), { x: n.x(), y: n.y(), ...fitText(el, { w: width, auto: false }) });
        continue;
      }
      if (byId.get(n.id())?.type !== 'palette') continue;
      const w = Math.max(MIN_SIZE, n.width() * Math.abs(n.scaleX()));
      const h = Math.max(MIN_SIZE, n.height() * Math.abs(n.scaleY()));
      n.setAttrs({ width: w, height: h, scaleX: n.scaleX() < 0 ? -1 : 1, scaleY: n.scaleY() < 0 ? -1 : 1 });
      sizePalette(n, w, h);
    }
    if (texts) setResizing(texts);
    const p = stage.current?.getPointerPosition();
    if (!p || !tr.getActiveAnchor()?.startsWith('rotater')) return;
    setTurning({ x: p.x + 16, y: p.y + 16, angle: shownAngle(tr.rotation()) });
  };

  const onTransformEnd = () => {
    setTurning(null);
    setResizing(null);
    const tr = transformer.current;
    if (!tr) return;
    if (dropped.current) {
      for (const [n, attrs] of before.current.nodes) {
        n.setAttrs(attrs);
        if (byId.get(n.id())?.type === 'palette') sizePalette(n, n.width(), n.height());
      }
      tr.forceUpdate();
      return;
    }
    const els = new Map(live.current.doc.elements.map((e) => [e.id, e]));
    const patches = new Map<string, Partial<BoardElement>>();
    for (const n of tr.nodes()) {
      const el = els.get(n.id());
      // A mirrored element keeps its negative scale; only the size is read from it.
      const sx = Math.abs(n.scaleX());
      const sy = Math.abs(n.scaleY());
      const w = Math.max(MIN_SIZE, n.width() * sx);
      const h = Math.max(MIN_SIZE, n.height() * sy);
      n.scaleX(n.scaleX() < 0 ? -1 : 1);
      n.scaleY(n.scaleY() < 0 ? -1 : 1);
      const base = { x: round(n.x()), y: round(n.y()), rotation: round(n.rotation()) };
      if (el?.type === 'text') {
        // stretching a text sideways changes where it wraps, not its size
        const width = Math.max(MIN_TEXT_WIDTH, w);
        n.width(width);
        patches.set(n.id(), { ...base, ...fitText(el, { w: round(width), auto: false }) });
      } else if (el?.type === 'path') {
        n.width(w);
        n.height(h);
        patches.set(n.id(), { ...base, w: round(w), h: round(h), points: scalePoints(el.points ?? [], w / Math.max(el.w, 1), h / Math.max(el.h, 1)) });
      } else {
        n.width(w);
        n.height(h);
        patches.set(n.id(), { ...base, w: round(w), h: round(h) });
      }
    }
    if (patches.size) live.current.onCommit(patches);
  };

  const onHandleDrag = (a: BoardElement, which: 'a' | 'b', node: Konva.Node, commit: boolean) => {
    const p = { x: node.x(), y: node.y() };
    const target = elementAt(live.current.doc.elements, p, a.id);
    if (!commit) {
      setEndDrag({ id: a.id, which, p, target });
      return;
    }
    setEndDrag(null);
    if (dropped.current) {
      const [x = 0, y = 0] = which === 'a' ? (a.points ?? []) : (a.points ?? []).slice(2);
      node.position({ x, y });
      return;
    }
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = a.points ?? [];
    const next: BoardElement = { ...a, points: which === 'a' ? [p.x, p.y, x2, y2] : [x1, y1, p.x, p.y], ...(which === 'a' ? { start: target ?? undefined } : { end: target ?? undefined }) };
    const r = resolveArrow(next, (id) => (id === a.id ? undefined : live.current.doc.elements.find((e) => e.id === id)));
    live.current.onCommit(new Map([[a.id, { ...arrowFields(r.a, r.b), start: r.start, end: r.end }]]));
  };

  /** The element an arrow being drawn or dragged would stick to, for the dashed outline. */
  const attachTargets = [
    ...(draft?.kind === 'arrow' ? [draft.start, draft.end] : []),
    ...(draggedEnd ? [draggedEnd.start, draggedEnd.end] : []),
  ].filter((id): id is string => !!id);

  const ghost = useMemo((): BoardElement | null => {
    if (!draft) return null;
    const st = props.style;
    const base = { id: 'draft', rotation: 0 };
    if (draft.kind === 'stroke') {
      const s = props.tool === 'highlighter' ? st.highlighter : st.pen;
      return { ...base, type: 'path', ...strokeBox(draft.points), color: s.color ?? undefined, thickness: s.thickness, opacity: s.opacity };
    }
    if (draft.kind === 'shape') {
      const b = cornerBox(draft.a, draft.b, draft.square);
      return { ...base, type: 'shape', ...b, shape: st.shape.shape, fill: st.shape.fill ?? undefined, color: st.shape.color ?? undefined, thickness: st.shape.thickness, opacity: st.shape.opacity };
    }
    if (draft.kind === 'arrow') {
      const probe: BoardElement = { ...base, type: 'arrow', ...arrowFields(draft.a, draft.b), start: draft.start ?? undefined, end: draft.end ?? undefined, heads: st.arrow.heads, color: st.arrow.color ?? undefined, thickness: st.arrow.thickness, opacity: st.arrow.opacity };
      const r = resolveArrow(probe, (id) => byId.get(id));
      return { ...probe, ...arrowFields(r.a, r.b) };
    }
    return null;
  }, [draft, props.style, props.tool, byId]);

  return (
    <div
      ref={host}
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', cursor: panning ? 'grabbing' : panMode ? 'grab' : editable ? (CURSOR[tool] ?? 'default') : 'default', touchAction: 'none' }}
      onPointerDown={onPointerDown}
      onPointerMove={(e) => {
        if (!selecting || e.buttons) return setLockAt((p) => (p ? null : p));
        const hit = lockedAt(local(e));
        if (!hit) return setLockAt((p) => (p ? null : p));
        const b = boundsOf(hit);
        const at = { x: (b.x + b.w) * view.scale + view.x - 22, y: b.y * view.scale + view.y + 6 };
        setLockAt((p) => (p && p.x === at.x && p.y === at.y ? p : at));
      }}
      onPointerLeave={() => setLockAt(null)}
      onContextMenu={(e) => {
        e.preventDefault();
        // A finger or pen resting before it draws is not asking for a menu; the tool's panel has the same settings.
        if (byFinger() && DRAW_TOOLS.has(tool)) return;
        // On an element its own handler opens the menu; here is empty space (or something locked).
        if (selecting && stage.current?.getIntersection(local(e))) return;
        if (!panMode) {
          const fixed = selecting ? lockedAt(local(e)) : null;
          live.current.onContext(fixed ? fixed.id : null, { x: e.clientX, y: e.clientY });
        }
      }}
    >
      <Stage ref={stage} width={width} height={height} x={view.x} y={view.y} scaleX={view.scale} scaleY={view.scale}>
        <Layer>
          {visible.map((el) => {
            if (hidden.has(el.id)) return null;
            if (el.type === 'item')
              return <ItemNode key={el.id} el={el} info={el.item === undefined ? undefined : items.get(el.item)} pxScale={pxScale} draggable={editable && !panMode && selecting} locked={locked.has(el.id)} handlers={handlers} />;
            if (!DRAWN_TYPES.has(el.type)) return null;
            let shown = draggedEnd && draggedEnd.id === el.id ? draggedEnd : (following?.get(el.id) ?? el);
            const sized = resizing?.get(el.id);
            if (sized) shown = { ...shown, ...sized };
            if (erasing?.has(el.id)) shown = { ...shown, opacity: (shown.opacity ?? 1) * 0.25 };
            return <DrawnNode key={el.id} el={shown} handlers={handlers} draggable={editable && !panMode && selecting && !locked.has(el.id)} scale={view.scale} ink={ink} ghost={locked.has(el.id)} editable={editable && selecting && !panMode} active={selected.has(el.id)} />;
          })}
          {ghost && <DrawnNode key="draft" el={ghost} handlers={handlers} draggable={false} scale={view.scale} ink={ink} ghost />}
          {draft?.kind === 'box' && (
            <Rect {...boxProps(cornerBox(draft.a, draft.b, false))} stroke={ACCENT} strokeWidth={1.5 / view.scale} dash={[6 / view.scale, 4 / view.scale]} listening={false} />
          )}
          {guides.map((g, i) => (
            <Line key={i} points={g.axis === 'x' ? [g.at, g.from, g.at, g.to] : [g.from, g.at, g.to, g.at]} stroke={ACCENT} strokeWidth={1 / view.scale} listening={false} />
          ))}
          {[...new Set(attachTargets)].map((id) => {
            const t = byId.get(id);
            return t ? <AttachMark key={id} el={t} scale={view.scale} /> : null;
          })}
          <Transformer
            ref={transformer}
            rotateEnabled={!upright}
            keepRatio={!free}
            ignoreStroke
            flipEnabled={false}
            enabledAnchors={anchors}
            rotationSnaps={shift ? SNAPS_15 : []}
            rotationSnapTolerance={7.5}
            anchorSize={touch ? 14 : 9}
            anchorCornerRadius={touch ? 4 : 2}
            anchorStroke={ACCENT}
            anchorFill="#ffffff"
            borderStroke={ACCENT}
            borderStrokeWidth={1.5}
            rotateAnchorOffset={touch ? 36 : 26}
            boundBoxFunc={(oldBox, newBox) => (Math.abs(newBox.width) < MIN_SIZE || Math.abs(newBox.height) < MIN_SIZE ? oldBox : newBox)}
            onTransformStart={onTransformStart}
            onTransform={onTransform}
            onTransformEnd={onTransformEnd}
            anchorStyleFunc={styleAnchor}
          />
          {handled &&
            (['a', 'b'] as const).map((which) => {
              const shown = draggedEnd && draggedEnd.id === handled.id ? draggedEnd : (following?.get(handled.id) ?? handled);
              const pts = shown.points ?? [];
              const at = which === 'a' ? { x: pts[0] ?? 0, y: pts[1] ?? 0 } : { x: pts[2] ?? 0, y: pts[3] ?? 0 };
              return (
                <Circle
                  key={which}
                  x={at.x}
                  y={at.y}
                  radius={(touch ? 9 : 6) / view.scale}
                  hitStrokeWidth={(touch ? 24 : 1.5) / view.scale}
                  fill="#ffffff"
                  stroke={ACCENT}
                  strokeWidth={1.5 / view.scale}
                  draggable
                  onDragMove={(e) => onHandleDrag(handled, which, e.target, false)}
                  onDragEnd={(e) => onHandleDrag(handled, which, e.target, true)}
                />
              );
            })}
        </Layer>
      </Stage>
      {turning && (
        <span aria-hidden style={{ position: 'absolute', left: turning.x, top: turning.y, padding: '3px 7px', borderRadius: 6, background: 'rgba(20, 21, 24, 0.85)', color: '#fff', font: '500 12px/1.2 Inter, sans-serif', fontVariantNumeric: 'tabular-nums', pointerEvents: 'none', whiteSpace: 'nowrap' }}>
          {turning.angle}°
        </span>
      )}
      {lockAt && (
        <span aria-hidden style={{ position: 'absolute', left: lockAt.x, top: lockAt.y, display: 'grid', placeItems: 'center', width: 18, height: 18, borderRadius: 5, background: 'rgba(20, 21, 24, 0.75)', color: '#fff', pointerEvents: 'none' }}>
          <Lock size={11} />
        </span>
      )}
      {marquee && (
        <div
          aria-hidden
          style={{
            position: 'absolute',
            left: Math.min(marquee.x1, marquee.x2),
            top: Math.min(marquee.y1, marquee.y2),
            width: Math.abs(marquee.x2 - marquee.x1),
            height: Math.abs(marquee.y2 - marquee.y1),
            border: '1px solid var(--focus)',
            background: 'color-mix(in srgb, var(--primary) 18%, transparent)',
            pointerEvents: 'none',
          }}
        />
      )}
    </div>
  );
}
