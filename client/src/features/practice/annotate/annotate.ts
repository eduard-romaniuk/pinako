/**
 * Annotations over a practice pose as plain data: the marks drawn, the
 * measure unit, and undo/redo. Points are in the image's own pixels, so the
 * marks stay in place when the window (and the image on screen) changes size.
 */
import { arrowParts, tracePath } from '@/features/boards/shapes';
import { start, type History as Timeline } from '@/lib/history';
import { segmentDistance } from '@/lib/segment';
import { matches, type KeyLike } from '@/lib/shortcuts';

export type AnnotateTool = 'pencil' | 'eraser' | 'line' | 'arrow' | 'rect' | 'ellipse' | 'measure' | 'unit' | 'protractor';

/** Ruler lines: drawn in the accent colour with ticks and a label, not on the canvas. */
export const isRuler = (m: Pick<Mark, 'tool'>) => m.tool === 'measure' || m.tool === 'unit';
/** Stroke widths on screen, in CSS pixels. */
export const STROKE_MIN = 1;
export const STROKE_MAX = 40;
export const DEFAULT_STROKE = 4;
/** The eraser is wider than the pen at the same setting. */
export const eraserPx = (stroke: number) => Math.max(8, stroke * 4);
/** Measure lines are always this thin, in the accent colour. */
export const MEASURE_PX = 2;
export const MEASURE_COLOUR = '#3b6fe0';

export const COLOURS: { value: string; title: string }[] = [
  { value: '#e5484d', title: 'Red' },
  { value: '#f5d90a', title: 'Yellow' },
  { value: '#46a758', title: 'Green' },
  { value: '#3b6fe0', title: 'Blue' },
  { value: '#ffffff', title: 'White' },
  { value: '#111111', title: 'Black' },
];

/** One thing drawn. Freehand tools keep every point; the others keep their two ends. */
export interface Mark {
  id: number;
  tool: AnnotateTool;
  /** x, y pairs in image pixels. */
  points: number[];
  colour: string;
  /** Stroke width in image pixels (rulers take theirs from their style). */
  width: number;
  /** A ruler's own settings, over the defaults. */
  style?: Partial<RulerStyle>;
  /** Where a ruler's length label was dragged to, from its usual place, in image pixels. */
  labelOffset?: [number, number];
}

export type Graduation = 'none' | 'units' | 'proportions';

/** How a ruler looks. Sizes are on screen, so they stay readable at any zoom. */
export interface RulerStyle {
  colour: string;
  /** The length label at the middle. */
  showValue: boolean;
  graduation: Graduation;
  halves: boolean;
  thirds: boolean;
  quarters: boolean;
  /** "½", "⅓"… beside the proportion notches. */
  proportionLabels: boolean;
  /** Ticks and notches, 0.5–2 (×). */
  notchSize: number;
  /** The length label, 0.5–2 (×). */
  valueSize: number;
  /** Line width in screen pixels, 1–40 (new rulers take the pen's stroke). */
  lineWidth: number;
}

export const DEFAULT_RULER: RulerStyle = {
  colour: '#3b6fe0',
  showValue: true,
  graduation: 'units',
  halves: true,
  thirds: true,
  quarters: false,
  proportionLabels: true,
  notchSize: 1,
  valueSize: 1,
  lineWidth: 2,
};

const clampNum = (v: unknown, lo: number, hi: number, fallback: number, step = 0.1) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v / step) * step)) : fallback;

/** Ruler settings read back from storage, with anything missing or out of range set to its default. */
export function cleanRulerStyle(raw: unknown): RulerStyle {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof RulerStyle, unknown>>;
  const d = DEFAULT_RULER;
  const bool = (v: unknown, f: boolean) => (typeof v === 'boolean' ? v : f);
  return {
    colour: typeof r.colour === 'string' && /^#[0-9a-f]{6}$/i.test(r.colour) ? r.colour : d.colour,
    showValue: bool(r.showValue, d.showValue),
    graduation: r.graduation === 'none' || r.graduation === 'units' || r.graduation === 'proportions' ? r.graduation : d.graduation,
    halves: bool(r.halves, d.halves),
    thirds: bool(r.thirds, d.thirds),
    quarters: bool(r.quarters, d.quarters),
    proportionLabels: bool(r.proportionLabels, d.proportionLabels),
    notchSize: clampNum(r.notchSize, 0.5, 2, d.notchSize),
    valueSize: clampNum(r.valueSize, 0.5, 2, d.valueSize),
    lineWidth: clampNum(r.lineWidth, 1, 40, d.lineWidth, 0.5),
  };
}

/** A ruler's settings: its own over the defaults. */
export const rulerStyle = (m: Pick<Mark, 'style'>, defaults: RulerStyle): RulerStyle => ({ ...defaults, ...m.style });

/** The proportion notches asked for, as fractions with their labels, left to right. */
export function proportionMarks(st: Pick<RulerStyle, 'halves' | 'thirds' | 'quarters'>): { f: number; label: string }[] {
  const out: { f: number; label: string }[] = [];
  if (st.quarters) out.push({ f: 0.25, label: '¼' }, { f: 0.75, label: '¾' });
  if (st.thirds) out.push({ f: 1 / 3, label: '⅓' }, { f: 2 / 3, label: '⅔' });
  if (st.halves) out.push({ f: 0.5, label: '½' });
  return out.sort((a, b) => a.f - b.f);
}

export interface Drawing {
  marks: Mark[];
  /** The length of one unit in image pixels, once one is defined. */
  unit: number | null;
}

export type History = Timeline<Drawing>;

/** Change one ruler's settings; null puts it back on the defaults. */
export function restyle(d: Drawing, id: number, patch: Partial<RulerStyle> | null): Drawing {
  const m = d.marks.find((x) => x.id === id);
  if (!m) return d;
  const style = patch === null ? undefined : { ...m.style, ...patch };
  return { ...d, marks: d.marks.map((x) => (x.id === id ? { ...x, style } : x)) };
}

/** Move a ruler's length label to `offset` from its usual place. */
export function moveLabel(d: Drawing, id: number, offset: [number, number]): Drawing {
  if (!d.marks.some((x) => x.id === id)) return d;
  return { ...d, marks: d.marks.map((x) => (x.id === id ? { ...x, labelOffset: offset } : x)) };
}

export const EMPTY_DRAWING: Drawing = { marks: [], unit: null };
export const emptyHistory = (): History => start(EMPTY_DRAWING);

export const isFreehand = (tool: AnnotateTool) => tool === 'pencil' || tool === 'eraser';

/** Whether an eraser stroke passes over a measure line. */
export function erases(eraser: Mark, line: Mark): boolean {
  const [ax = 0, ay = 0, bx = 0, by = 0] = line.points;
  const reach = eraser.width / 2 + line.width / 2;
  for (let i = 0; i + 1 < eraser.points.length; i += 2) {
    if (segmentDistance(eraser.points[i]!, eraser.points[i + 1]!, ax, ay, bx, by) <= reach) return true;
  }
  return false;
}

/**
 * The drawing with one more mark. An eraser rubs out the pixels of what is
 * under it (when drawn) and takes away the measure lines it crosses.
 */
export function addMark(d: Drawing, mark: Mark): Drawing {
  if (mark.tool !== 'eraser') return { ...d, marks: [...d.marks, mark] };
  const gone = new Set(d.marks.filter((m) => isRuler(m) && erases(mark, m)).map((m) => m.id));
  const marks = [...d.marks.filter((m) => !gone.has(m.id)), mark];
  const unitGone = d.marks.some((m) => m.tool === 'unit' && gone.has(m.id));
  return { ...d, marks, unit: unitGone ? null : d.unit };
}

export function removeMark(d: Drawing, id: number): Drawing {
  if (!d.marks.some((m) => m.id === id)) return d;
  const unitGone = d.marks.some((m) => m.id === id && m.tool === 'unit');
  return { ...d, marks: d.marks.filter((m) => m.id !== id), unit: unitGone ? null : d.unit };
}

/** Everything wiped, the unit line (and so the unit) too. */
export function clear(d: Drawing): Drawing {
  if (d.marks.length === 0 && d.unit === null) return d;
  return { marks: [], unit: null };
}

/**
 * Make a line the unit: it stays on the image, and its length is the unit.
 * An earlier unit line goes. With null, the unit and its line go.
 */
export function defineUnit(d: Drawing, line: Mark | null): Drawing {
  const length = line ? lineLength(line) : 0;
  if (!line && d.unit === null) return d;
  const marks = d.marks.filter((m) => m.tool !== 'unit');
  return line && length > 0 ? { marks: [...marks, { ...line, tool: 'unit' }], unit: length } : { marks, unit: null };
}

/** The protractor's ruler: from a, one unit long, pointing at b. */
export function protractorLine(ax: number, ay: number, bx: number, by: number, unit: number): number[] {
  return [ax, ay, ...atLength(ax, ay, bx, by, unit)];
}

/** Whether nothing is drawn (only erasers, or nothing at all). */
export const isBlank = (d: Drawing) => !d.marks.some((m) => m.tool !== 'eraser');

export function lineLength(m: Pick<Mark, 'points'>): number {
  const [ax = 0, ay = 0, bx = 0, by = 0] = m.points;
  return Math.hypot(bx - ax, by - ay);
}

/** A length in units, to one decimal: "1 unit", "5.9 units". */
export function formatUnits(length: number, unit: number): string {
  const n = Math.round((length / unit) * 10) / 10;
  return `${n} ${n === 1 ? 'unit' : 'units'}`;
}

/** What a measure line's label says: its length in units, or in image pixels before there is a unit. */
export function measureLabel(m: Pick<Mark, 'points'>, d: Pick<Drawing, 'unit'>): string {
  const length = lineLength(m);
  return d.unit ? formatUnits(length, d.unit) : `${Math.round(length)} px`;
}

/** "1 unit = 15 px", rounded to whole image pixels. */
export const unitText = (unit: number) => `1 unit = ${Math.round(unit)} px`;

/**
 * Where a measure line's notches go: one every unit from its start, as
 * fractions of its length. None lands on (or within a hair of) its end,
 * which has its own tick. An 88 px line with a 15 px unit has 5.
 */
export function unitNotches(length: number, unit: number | null): number[] {
  if (!unit || unit <= 0 || length <= 0) return [];
  const out: number[] = [];
  // at most 500 notches: past that they would be a solid line anyway
  for (let at = unit; at < length - 0.5 && out.length < 500; at += unit) out.push(at / length);
  return out;
}

/** The end of a line from a–b's start towards b, made `length` long (Shift with the ruler). */
export function atLength(ax: number, ay: number, bx: number, by: number, length: number): [number, number] {
  const d = Math.hypot(bx - ax, by - ay);
  if (d === 0) return [ax + length, ay];
  return [ax + ((bx - ax) / d) * length, ay + ((by - ay) / d) * length];
}

const SNAP = Math.PI / 4;

/**
 * Where the drag's end goes with Shift held: lines snap to 45° steps
 * (keeping their length), boxes become squares (as wide as the longer side).
 */
export function constrain(tool: AnnotateTool, ax: number, ay: number, bx: number, by: number): [number, number] {
  const dx = bx - ax;
  const dy = by - ay;
  if (tool === 'rect' || tool === 'ellipse') {
    const m = Math.max(Math.abs(dx), Math.abs(dy));
    return [ax + Math.sign(dx || 1) * m, ay + Math.sign(dy || 1) * m];
  }
  if (tool === 'line' || tool === 'arrow' || tool === 'measure' || tool === 'unit') {
    const len = Math.hypot(dx, dy);
    const angle = Math.round(Math.atan2(dy, dx) / SNAP) * SNAP;
    // round away float dust so straight lines stay exactly straight
    const r = (v: number) => Math.round(v * 1e6) / 1e6;
    return [r(ax + len * Math.cos(angle)), r(ay + len * Math.sin(angle))];
  }
  return [bx, by];
}

/** Arrow heads and measure end ticks are at least this many screen pixels, scaled to the image by `k`. */
const TICK_PX = 9;

/**
 * Draw the marks (not the measure lines) in image pixels. Erasers rub out
 * what was drawn before them, so draw onto a layer of its own and put that
 * over the image.
 */
export function drawMarks(ctx: CanvasRenderingContext2D, marks: readonly Mark[]): void {
  for (const m of marks) {
    if (isRuler(m)) continue;
    ctx.save();
    ctx.globalCompositeOperation = m.tool === 'eraser' ? 'destination-out' : 'source-over';
    ctx.strokeStyle = m.tool === 'eraser' ? '#000' : m.colour;
    ctx.lineWidth = m.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const [ax = 0, ay = 0, bx = 0, by = 0] = m.points;
    if (isFreehand(m.tool)) tracePath(ctx, m.points);
    else if (m.tool === 'line') {
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
    } else if (m.tool === 'arrow') {
      const parts = arrowParts({ x: ax, y: ay }, { x: bx, y: by }, m.width, 'end');
      ctx.moveTo(parts.line[0]!, parts.line[1]!);
      ctx.lineTo(parts.line[2]!, parts.line[3]!);
      for (const h of parts.heads) {
        ctx.moveTo(h[0]!, h[1]!);
        ctx.lineTo(h[2]!, h[3]!);
        ctx.lineTo(h[4]!, h[5]!);
      }
    } else if (m.tool === 'rect') ctx.rect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay));
    else if (m.tool === 'ellipse') ctx.ellipse((ax + bx) / 2, (ay + by) / 2, Math.abs(bx - ax) / 2, Math.abs(by - ay) / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

/** A tick square to a line at fraction `f` of the way along it: [x1, y1, x2, y2]. */
export function tickAt(points: readonly number[], f: number, half: number): number[] {
  const [ax = 0, ay = 0, bx = 0, by = 0] = points;
  const len = Math.hypot(bx - ax, by - ay) || 1;
  const nx = (-(by - ay) / len) * half;
  const ny = ((bx - ax) / len) * half;
  const x = ax + (bx - ax) * f;
  const y = ay + (by - ay) * f;
  return [x - nx, y - ny, x + nx, y + ny];
}

/** The ends of a measure line's two ticks, square to it: [x1, y1, x2, y2] for each end. */
export function measureTicks(m: Pick<Mark, 'points'>, half: number): [number[], number[]] {
  return [tickAt(m.points, 0, half), tickAt(m.points, 1, half)];
}

/** Notches are shorter than the end ticks. */
export const NOTCH_SHARE = 0.75;

/**
 * Dashes for a line `width` wide: long enough to read as dashes at any
 * width. Round caps eat half a width into each gap, so gaps get a width more.
 */
export function dashFor(width: number, px = 1): [number, number] {
  return [Math.max(5 * px, width * 2.5), Math.max(4 * px, width * 2) + width];
}

/** A ruler as lines and text, ready to draw on screen (SVG) or in the export (canvas). */
export interface RulerParts {
  colour: string;
  width: number;
  /** Dash and gap lengths for a dashed line (the unit line), else null. They grow with the line's width. */
  dash: [number, number] | null;
  line: number[];
  ticks: number[][];
  /** Labels beside proportion notches. */
  marks: { x: number; y: number; text: string }[];
  /** The length label at the middle, if shown. */
  value: { x: number; y: number; text: string; filled: boolean } | null;
  /** Font size of the length label. */
  font: number;
}

/**
 * A ruler's parts in output units: `scale` turns image pixels into output
 * units, `px` is output units per screen pixel (1 on screen, image pixels
 * per screen pixel in the export).
 */
export function rulerParts(m: Mark, d: Pick<Drawing, 'unit'>, defaults: RulerStyle, scale: number, px: number): RulerParts {
  const st = rulerStyle(m, defaults);
  const line = m.points.slice(0, 4).map((v) => v * scale);
  const unitLine = m.tool === 'unit';
  const half = TICK_PX * st.notchSize * px;
  const ticks = [tickAt(line, 0, half), tickAt(line, 1, half)];
  const marks: RulerParts['marks'] = [];
  if (!unitLine && st.graduation === 'units') {
    for (const f of unitNotches(lineLength(m), d.unit)) ticks.push(tickAt(line, f, half * NOTCH_SHARE));
  } else if (!unitLine && st.graduation === 'proportions') {
    for (const p of proportionMarks(st)) {
      ticks.push(tickAt(line, p.f, half * (p.f === 0.5 ? 0.85 : NOTCH_SHARE)));
      if (st.proportionLabels) {
        // on the far side of the notch from the length label's middle
        const t = tickAt(line, p.f, half + 8 * st.notchSize * px);
        marks.push({ x: t[2]!, y: t[3]!, text: p.label });
      }
    }
  }
  const [ax = 0, ay = 0, bx = 0, by = 0] = line;
  const font = 12 * st.valueSize * px;
  // a notch at the middle would hide under the length label: move the label to the other side
  const aside = !unitLine && st.graduation === 'proportions' && st.halves ? tickAt(line, 0.5, half + font * 2.4) : null;
  return {
    colour: st.colour,
    width: st.lineWidth * px,
    dash: unitLine ? dashFor(st.lineWidth * px, px) : null,
    line,
    ticks,
    marks,
    value: st.showValue
      ? {
          x: (aside ? aside[0]! : (ax + bx) / 2) + (m.labelOffset?.[0] ?? 0) * scale,
          y: (aside ? aside[1]! : (ay + by) / 2) + (m.labelOffset?.[1] ?? 0) * scale,
          text: unitLine ? '1 unit' : measureLabel(m, d),
          filled: unitLine,
        }
      : null,
    font,
  };
}

/**
 * Draw the rulers with their labels, for the export. `k` is image pixels
 * per screen pixel, so ticks and labels come out the size they were on
 * screen.
 */
export function drawMeasures(ctx: CanvasRenderingContext2D, d: Drawing, k: number, defaults: RulerStyle): void {
  ctx.save();
  ctx.lineCap = 'round';
  for (const m of d.marks) {
    if (!isRuler(m)) continue;
    const r = rulerParts(m, d, defaults, 1, k);
    ctx.strokeStyle = r.colour;
    ctx.lineWidth = r.width;
    ctx.setLineDash(r.dash ?? []);
    ctx.beginPath();
    ctx.moveTo(r.line[0]!, r.line[1]!);
    ctx.lineTo(r.line[2]!, r.line[3]!);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    for (const t of r.ticks) {
      ctx.moveTo(t[0]!, t[1]!);
      ctx.lineTo(t[2]!, t[3]!);
    }
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${11 * k}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = r.colour;
    for (const p of r.marks) ctx.fillText(p.text, p.x, p.y);
    if (r.value) {
      // the label in a pill at the middle of the line
      ctx.font = `500 ${r.font}px Inter, system-ui, sans-serif`;
      const w = ctx.measureText(r.value.text).width + r.font;
      const h = r.font * 1.8;
      ctx.fillStyle = r.value.filled ? r.colour : 'rgba(20, 21, 24, 0.88)';
      ctx.beginPath();
      ctx.roundRect(r.value.x - w / 2, r.value.y - h / 2, w, h, 4 * k);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(r.value.text, r.value.x, r.value.y);
    }
  }
  if (d.unit) {
    // the unit in a pill at the top left, like on screen
    const text = unitText(d.unit);
    const size = 12 * k;
    ctx.font = `500 ${size}px Inter, system-ui, sans-serif`;
    const w = ctx.measureText(text).width + 18 * k;
    const h = size + 10 * k;
    ctx.fillStyle = MEASURE_COLOUR;
    ctx.beginPath();
    ctx.roundRect(8 * k, 8 * k, w, h, h / 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 17 * k, 8 * k + h / 2);
  }
  ctx.restore();
}

/** The tool a key picks while annotating. */
const TOOL_KEYS: [string, AnnotateTool][] = [
  ['annotate.pencil', 'pencil'],
  ['annotate.eraser', 'eraser'],
  ['annotate.line', 'line'],
  ['annotate.ruler', 'measure'],
  ['annotate.unit', 'unit'],
  ['annotate.protractor', 'protractor'],
];
export function toolForKey(e: KeyLike): AnnotateTool | null {
  return TOOL_KEYS.find(([id]) => matches(e, id))?.[1] ?? null;
}
