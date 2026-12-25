import { X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { cx } from '@/components/ui';
import { byFinger } from '@/lib/longPress';
import { segmentDistance } from '@/lib/segment';
import {
  atLength,
  constrain,
  drawMarks,
  eraserPx,
  isFreehand,
  isRuler,
  lineLength,
  MEASURE_PX,
  protractorLine,
  rulerParts,
  rulerStyle,
  unitText,
  type AnnotateTool,
  type Mark,
} from './annotate';
import { RulerPanel } from './RulerPanel';
import type { Annotate } from './useAnnotate';
import s from './Annotate.module.css';

interface Size {
  width: number;
  height: number;
}

/** A mark being drawn: what the pointer has done so far. */
interface Draft {
  tool: AnnotateTool;
  points: number[];
  colour: string;
  width: number;
  style?: Mark['style'];
}

/**
 * The drawing over the pose's image while annotating: the light table, the
 * marks on a canvas, and the measure lines with their labels. It fills the
 * image's frame; points are kept in the image's own pixels.
 */
export function AnnotateLayer({ annotate, img, natural, shown }: { annotate: Annotate; img: HTMLImageElement; natural: Size; shown: Size }) {
  const { drawing, tool } = annotate;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  /** Counts label drags, so each is its own undo step. */
  const drags = useRef(0);
  /** The press that draws now, and how to take it back. */
  const press = useRef<{ type: string; cancel: () => void } | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  /** Image pixels per screen pixel. */
  const k = natural.width / shown.width;

  useEffect(() => {
    annotate.frame.current = { img, natural, shown };
  });
  useEffect(
    () => () => {
      annotate.frame.current = null;
    },
    [annotate.frame],
  );

  // the marks, redrawn whenever they or the size change
  useLayoutEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(shown.width * dpr);
    c.height = Math.round(shown.height * dpr);
    ctx.setTransform(c.width / natural.width, 0, 0, c.height / natural.height, 0, 0);
    ctx.clearRect(0, 0, natural.width, natural.height);
    drawMarks(ctx, draft ? [...drawing.marks, { ...draft, id: 0 }] : drawing.marks);
  }, [drawing.marks, draft, shown.width, shown.height, natural.width, natural.height]);

  const toImage = (e: { clientX: number; clientY: number }, box: DOMRect) =>
    [((e.clientX - box.left) / box.width) * natural.width, ((e.clientY - box.top) / box.height) * natural.height] as const;

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    // A pen goes before the hand that rests on the screen, whichever came first.
    if (press.current?.type === 'pen' && e.pointerType === 'touch') return;
    // A second finger takes back what the first has begun.
    press.current?.cancel();
    if (e.pointerType === 'touch' && !e.isPrimary) return;
    annotate.setMenu(null);
    annotate.setRulerPanel(null);
    const el = e.currentTarget;
    const box = el.getBoundingClientRect();
    const [x, y] = toImage(e, box);
    const width =
      (tool === 'eraser' ? eraserPx(annotate.size) : tool === 'measure' || tool === 'unit' || tool === 'protractor' ? MEASURE_PX : annotate.size) * k;
    /** With Shift down, a ruler keeps the length it had when Shift was pressed. */
    let locked: number | null = null;
    const unit = drawing.unit;
    if (tool === 'protractor' && !unit) return;
    const ruler = tool === 'measure' || tool === 'unit' || tool === 'protractor';
    let current: Draft = {
      ...(ruler ? { style: { colour: annotate.colour, lineWidth: annotate.size } } : {}),
      tool,
      points: isFreehand(tool) ? [x, y] : tool === 'protractor' && unit ? protractorLine(x, y, x, y, unit) : [x, y, x, y],
      colour: annotate.colour,
      width,
    };
    setDraft(current);
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      const [mx, my] = toImage(ev, box);
      if (isFreehand(tool)) {
        const n = current.points.length;
        // skip points closer than a screen pixel or so
        if (Math.hypot(mx - current.points[n - 2]!, my - current.points[n - 1]!) < 1.5 * k) return;
        current = { ...current, points: [...current.points, mx, my] };
      } else if (tool === 'protractor' && unit) {
        current = { ...current, points: protractorLine(x, y, mx, my, unit) };
      } else if (tool === 'measure') {
        if (!ev.shiftKey) locked = null;
        else if (locked === null) locked = lineLength(current);
        const [bx, by] = locked !== null && locked > 0 ? atLength(x, y, mx, my, locked) : [mx, my];
        current = { ...current, points: [x, y, bx, by] };
      } else {
        const [bx, by] = ev.shiftKey ? constrain(tool, x, y, mx, my) : [mx, my];
        current = { ...current, points: [x, y, bx, by] };
      }
      setDraft(current);
    };
    const cancel = () => {
      press.current = null;
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      setDraft(null);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      cancel();
      if (ev.type === 'pointercancel') return;
      const [ax = 0, ay = 0, bx = 0, by = 0] = current.points;
      // a click with a shape tool draws nothing; a click with the pencil is a dot
      if (tool === 'protractor') return annotate.add({ ...current, tool: 'measure' });
      if (!isFreehand(tool) && Math.hypot(bx - ax, by - ay) < 3 * k) return;
      if (tool === 'unit') annotate.defineUnit(current);
      else annotate.add(current);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    press.current = { type: e.pointerType, cancel };
  };

  const sx = shown.width / natural.width;
  const rulers: Mark[] = drawing.marks.filter(isRuler);
  if (draft && (draft.tool === 'measure' || draft.tool === 'unit' || draft.tool === 'protractor'))
    rulers.push({ ...draft, tool: draft.tool === 'unit' ? 'unit' : 'measure', id: 0 });
  const parts = rulers.map((m) => ({ m, r: rulerParts(m, drawing, annotate.rulerDefaults, sx, 1) }));

  /** Right-click on (or near) a ruler: its settings. */
  const contextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left;
    const py = e.clientY - box.top;
    let best: { id: number; d: number } | null = null;
    for (const { m, r } of parts) {
      if (m.id === 0) continue;
      const d = segmentDistance(px, py, r.line[0]!, r.line[1]!, r.line[2]!, r.line[3]!);
      if (d <= (byFinger() ? 22 : 10) && (!best || d < best.d)) best = { id: m.id, d };
    }
    if (!best) return;
    // the finger that held did not mean to draw
    press.current?.cancel();
    annotate.setRulerPanel({ id: best.id, x: e.clientX + 12, y: e.clientY });
  };
  const open = annotate.rulerPanel;
  const openMark = typeof open?.id === 'number' ? drawing.marks.find((m) => m.id === open.id) : undefined;

  return (
    <div className={s.layer}>
      {drawing.unit && (
        <div className={s.unitPill}>
          {unitText(drawing.unit)}
          <button type="button" title="Clear the unit" aria-label="Clear the unit" onClick={() => annotate.defineUnit(null)}>
            <X size={12} aria-hidden />
          </button>
        </div>
      )}
      <div
        className={cx(s.surface, tool === 'eraser' && s.surfaceEraser)}
        onPointerDown={down}
        onContextMenu={contextMenu}
        onPointerMove={(e) => {
          if (tool !== 'eraser') return;
          const r = e.currentTarget.getBoundingClientRect();
          setHover({ x: e.clientX - r.left, y: e.clientY - r.top });
        }}
        onPointerLeave={() => setHover(null)}
      >
        <canvas ref={canvas} className={s.canvas} aria-hidden />
        <svg className={s.measures} width={shown.width} height={shown.height} aria-hidden>
          {parts.map(({ m, r }) => (
            <g key={m.id} stroke={r.colour} strokeWidth={r.width} strokeLinecap="round">
              <line x1={r.line[0]} y1={r.line[1]} x2={r.line[2]} y2={r.line[3]} strokeDasharray={r.dash ? r.dash.join(' ') : undefined} />
              {r.ticks.map((t, n) => (
                <line key={n} x1={t[0]} y1={t[1]} x2={t[2]} y2={t[3]} />
              ))}
              {r.marks.map((p) => (
                <text key={p.text} x={p.x} y={p.y} className={s.proportionLabel} fill={r.colour} stroke="none" textAnchor="middle" dominantBaseline="central">
                  {p.text}
                </text>
              ))}
            </g>
          ))}
        </svg>
        {tool === 'eraser' && hover && (
          <div className={s.eraserRing} style={{ left: hover.x, top: hover.y, width: eraserPx(annotate.size), height: eraserPx(annotate.size) }} aria-hidden />
        )}
      </div>
      {parts.map(({ m, r }) => {
        if (!r.value) return null;
        const style = { left: r.value.x, top: r.value.y, fontSize: r.font, background: r.value.filled ? r.colour : undefined };
        if (m.id === 0) {
          return (
            <span key="draft" className={s.measureLabel} style={style}>
              {m.tool === 'unit' ? unitText(lineLength(m)) : r.value.text}
            </span>
          );
        }
        const openPanel = (e: { clientX: number; clientY: number }) =>
          annotate.setRulerPanel(open?.id === m.id ? null : { id: m.id, x: e.clientX + 12, y: e.clientY });
        // drag the label to move it; a click without moving opens the settings
        const grab = (e: ReactPointerEvent<HTMLButtonElement>) => {
          e.stopPropagation();
          if (e.button !== 0) return;
          const el = e.currentTarget;
          el.setPointerCapture(e.pointerId);
          const start = { x: e.clientX, y: e.clientY };
          const from = m.labelOffset ?? [0, 0];
          const key = `label:${m.id}:${++drags.current}`;
          let moved = false;
          const move = (ev: PointerEvent) => {
            const dx = ev.clientX - start.x;
            const dy = ev.clientY - start.y;
            if (!moved && Math.hypot(dx, dy) < 3) return;
            moved = true;
            annotate.moveLabel(m.id, [from[0] + dx / sx, from[1] + dy / sx], key);
          };
          const up = (ev: PointerEvent) => {
            el.removeEventListener('pointermove', move);
            el.removeEventListener('pointerup', up);
            el.removeEventListener('pointercancel', up);
            if (!moved && ev.type === 'pointerup') openPanel(ev);
          };
          el.addEventListener('pointermove', move);
          el.addEventListener('pointerup', up);
          el.addEventListener('pointercancel', up);
        };
        return (
          <button
            key={m.id}
            type="button"
            className={cx(s.measureLabel, s.measureLabelButton)}
            style={style}
            title="Click for ruler settings"
            onPointerDown={grab}
            onContextMenu={(e) => {
              e.preventDefault();
              openPanel(e);
            }}
          >
            {r.value.text}
          </button>
        );
      })}
      {open && openMark && (
        <RulerPanel
          title={openMark.tool === 'unit' ? 'Unit line' : 'Ruler'}
          unitLine={openMark.tool === 'unit'}
          style={rulerStyle(openMark, annotate.rulerDefaults)}
          at={{ x: open.x, y: open.y }}
          onChange={(patch) => annotate.restyle(openMark.id, patch)}
          onReset={openMark.style ? () => annotate.restyle(openMark.id, null) : undefined}
          onRemove={() => {
            if (openMark.tool === 'unit') annotate.defineUnit(null);
            else annotate.remove(openMark.id);
            annotate.setRulerPanel(null);
          }}
          onClose={() => annotate.setRulerPanel(null)}
        />
      )}
    </div>
  );
}
