import { segmentDistance } from '@/lib/segment';
import type { BoardDoc, BoardElement, Point, Rect } from './types';

/** Geometry for the things you draw on a board: strokes, arrows and their attachments. All pure. */

type Placed = Pick<BoardElement, 'x' | 'y' | 'w' | 'h' | 'rotation'>;

const rad = (deg: number) => (deg * Math.PI) / 180;

/** A board point as seen from an element's own corner and angle (0, 0 is its top-left). */
export function toLocal(e: Pick<Placed, 'x' | 'y' | 'rotation'>, p: Point): Point {
  const a = rad(-e.rotation);
  const dx = p.x - e.x;
  const dy = p.y - e.y;
  return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
}

/** The reverse of toLocal. */
export function toWorld(e: Pick<Placed, 'x' | 'y' | 'rotation'>, p: Point): Point {
  const a = rad(e.rotation);
  return { x: e.x + p.x * Math.cos(a) - p.y * Math.sin(a), y: e.y + p.x * Math.sin(a) + p.y * Math.cos(a) };
}

export const centreOf = (e: Placed): Point => toWorld(e, { x: e.w / 2, y: e.h / 2 });

export function inElement(e: Placed, p: Point, pad = 0): boolean {
  const l = toLocal(e, p);
  return l.x >= -pad && l.y >= -pad && l.x <= e.w + pad && l.y <= e.h + pad;
}

/** What an arrow can stick to. */
const CONNECTABLE = new Set(['item', 'text', 'shape', 'palette']);

/** The id of the front-most element an arrow could stick to at `p`, or null. */
export function elementAt(elements: readonly BoardElement[], p: Point, exclude?: string): string | null {
  for (let i = elements.length - 1; i >= 0; i--) {
    const e = elements[i]!;
    if (e.id !== exclude && CONNECTABLE.has(e.type) && inElement(e, p)) return e.id;
  }
  return null;
}

/**
 * Where the line from an element's centre towards `toward` leaves its box
 * (plus `gap` outside it). When `toward` is inside the box this is the centre.
 */
export function edgePoint(box: Placed, toward: Point, gap = 6): Point {
  const c = centreOf(box);
  const a = rad(-box.rotation);
  const vx = toward.x - c.x;
  const vy = toward.y - c.y;
  const lx = vx * Math.cos(a) - vy * Math.sin(a);
  const ly = vx * Math.sin(a) + vy * Math.cos(a);
  const len = Math.hypot(lx, ly);
  if (len < 1e-6) return c;
  const t = Math.min(lx === 0 ? Infinity : box.w / 2 / Math.abs(lx), ly === 0 ? Infinity : box.h / 2 / Math.abs(ly));
  if (t >= 1) return c;
  const reach = t * len + gap;
  return toWorld(box, { x: box.w / 2 + (lx / len) * reach, y: box.h / 2 + (ly / len) * reach });
}

export type Lookup = (id: string) => BoardElement | undefined;

/** Both ends of an arrow, with attached ends pointing at the edge of what they stick to. */
export function resolveArrow(arrow: BoardElement, lookup: Lookup): { a: Point; b: Point; start?: string; end?: string } {
  const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = arrow.points ?? [];
  const a = { x: x1, y: y1 };
  const b = { x: x2, y: y2 };
  const ta = arrow.start ? lookup(arrow.start) : undefined;
  const tb = arrow.end ? lookup(arrow.end) : undefined;
  const ca = ta ? centreOf(ta) : a;
  const cb = tb ? centreOf(tb) : b;
  return { a: ta ? edgePoint(ta, cb) : a, b: tb ? edgePoint(tb, ca) : b, start: ta ? arrow.start : undefined, end: tb ? arrow.end : undefined };
}

const round = (n: number) => Math.round(n * 100) / 100;

/** The stored fields of an arrow from `a` to `b`: its points and the box around them. */
export function arrowFields(a: Point, b: Point): Pick<BoardElement, 'x' | 'y' | 'w' | 'h' | 'rotation' | 'points'> {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x: round(x), y: round(y), w: round(Math.abs(a.x - b.x)), h: round(Math.abs(a.y - b.y)), rotation: 0, points: [round(a.x), round(a.y), round(b.x), round(b.y)] };
}

/**
 * Keep attached arrows on their elements: after anything moved, their ends are
 * recomputed. An end whose element is gone stays where it was. Returns the same
 * document when nothing changed.
 */
export function syncArrows(doc: BoardDoc): BoardDoc {
  if (!doc.elements.some((e) => e.type === 'arrow' && (e.start || e.end))) return doc;
  const byId = new Map(doc.elements.map((e) => [e.id, e]));
  const lookup: Lookup = (id) => {
    const t = byId.get(id);
    return t && t.type !== 'arrow' ? t : undefined;
  };
  let changed = false;
  const elements = doc.elements.map((e) => {
    if (e.type !== 'arrow' || (!e.start && !e.end)) return e;
    const r = resolveArrow(e, lookup);
    const f = arrowFields(r.a, r.b);
    const same = r.start === e.start && r.end === e.end && f.points!.every((v, i) => v === e.points?.[i]) && f.x === e.x && f.y === e.y && f.w === e.w && f.h === e.h;
    if (same) return e;
    changed = true;
    const { start: _s, end: _e, ...rest } = e;
    return { ...rest, ...f, ...(r.start ? { start: r.start } : {}), ...(r.end ? { end: r.end } : {}) };
  });
  return changed ? { ...doc, elements } : doc;
}

/** The arrows' ends to show while elements are being dragged by `offsets` (arrows that are dragged themselves are left to the drag). */
export function liveArrows(elements: readonly BoardElement[], offsets: ReadonlyMap<string, Point>): Map<string, BoardElement> {
  const moved = (e: BoardElement) => {
    const o = offsets.get(e.id);
    return o ? { ...e, x: e.x + o.x, y: e.y + o.y } : e;
  };
  const byId = new Map(elements.map((e) => [e.id, e]));
  const lookup: Lookup = (id) => {
    const t = byId.get(id);
    return t && t.type !== 'arrow' ? moved(t) : undefined;
  };
  const out = new Map<string, BoardElement>();
  for (const e of elements) {
    if (e.type !== 'arrow' || offsets.has(e.id) || (!e.start && !e.end)) continue;
    const r = resolveArrow(e, lookup);
    out.set(e.id, { ...e, ...arrowFields(r.a, r.b) });
  }
  return out;
}

/**
 * Patches for arrows after their elements were moved together with `moving`:
 * an end whose element moves too stays stuck, the others come loose and move
 * with the arrow.
 */
export function moveArrow(arrow: BoardElement, d: Point, moving: ReadonlySet<string>, lookup: Lookup): Partial<BoardElement> {
  const r = resolveArrow(arrow, lookup);
  const keepStart = !!arrow.start && moving.has(arrow.start);
  const keepEnd = !!arrow.end && moving.has(arrow.end);
  const a = { x: r.a.x + d.x, y: r.a.y + d.y };
  const b = { x: r.b.x + d.x, y: r.b.y + d.y };
  return { ...arrowFields(a, b), start: keepStart ? arrow.start : undefined, end: keepEnd ? arrow.end : undefined };
}

/** Distance from p to the segment a–b. */
const distToSegment = (p: Point, a: Point, b: Point) => segmentDistance(p.x, p.y, a.x, a.y, b.x, b.y);

/** Thin out a freehand line (Ramer–Douglas–Peucker): points closer than `tolerance` to the simplified line go. */
export function simplify(points: readonly number[], tolerance: number): number[] {
  const n = points.length / 2;
  if (n < 3) return [...points];
  const at = (i: number): Point => ({ x: points[i * 2]!, y: points[i * 2 + 1]! });
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let far = 0;
    let index = -1;
    for (let i = s + 1; i < e; i++) {
      const d = distToSegment(at(i), at(s), at(e));
      if (d > far) {
        far = d;
        index = i;
      }
    }
    if (index >= 0 && far > tolerance) {
      keep[index] = 1;
      stack.push([s, index], [index, e]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(points[i * 2]!, points[i * 2 + 1]!);
  return out;
}

/** A stroke as an element's fields: its box, and the points relative to the box's corner. */
export function strokeBox(points: readonly number[]): Pick<BoardElement, 'x' | 'y' | 'w' | 'h' | 'rotation' | 'points'> {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (let i = 0; i < points.length; i += 2) {
    left = Math.min(left, points[i]!);
    right = Math.max(right, points[i]!);
    top = Math.min(top, points[i + 1]!);
    bottom = Math.max(bottom, points[i + 1]!);
  }
  const rel = points.map((v, i) => round(v - (i % 2 === 0 ? left : top)));
  return { x: round(left), y: round(top), w: Math.max(1, round(right - left)), h: Math.max(1, round(bottom - top)), rotation: 0, points: rel };
}

/** A path scaled to a new box (when it was resized). */
export function scalePoints(points: readonly number[], sx: number, sy: number): number[] {
  return points.map((v, i) => round(v * (i % 2 === 0 ? sx : sy)));
}

/** Does a stroke pass within `tolerance` of the board point p (its own width counts)? */
export function pathHit(e: BoardElement, p: Point, tolerance: number): boolean {
  const pts = e.points ?? [];
  if (pts.length < 2) return false;
  const l = toLocal(e, p);
  const q = { x: e.flipX ? e.w - l.x : l.x, y: e.flipY ? e.h - l.y : l.y };
  const reach = (e.thickness ?? 4) / 2 + tolerance;
  if (pts.length === 2) return Math.hypot(q.x - pts[0]!, q.y - pts[1]!) <= reach;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    if (distToSegment(q, { x: pts[i]!, y: pts[i + 1]! }, { x: pts[i + 2]!, y: pts[i + 3]! }) <= reach) return true;
  }
  return false;
}

/** The ids of the strokes the point touches. */
export function pathsAt(elements: readonly BoardElement[], p: Point, tolerance: number): string[] {
  return elements.filter((e) => e.type === 'path' && pathHit(e, p, tolerance)).map((e) => e.id);
}

/** Trace a smoothed line through the points (each point is a control point between midpoints). */
export function tracePath(ctx: { moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; quadraticCurveTo(cx: number, cy: number, x: number, y: number): void }, pts: readonly number[]) {
  const n = pts.length / 2;
  if (n === 0) return;
  ctx.moveTo(pts[0]!, pts[1]!);
  if (n === 1) {
    ctx.lineTo(pts[0]! + 0.01, pts[1]!);
    return;
  }
  for (let i = 1; i < n - 1; i++) {
    const mx = (pts[i * 2]! + pts[i * 2 + 2]!) / 2;
    const my = (pts[i * 2 + 1]! + pts[i * 2 + 3]!) / 2;
    ctx.quadraticCurveTo(pts[i * 2]!, pts[i * 2 + 1]!, mx, my);
  }
  ctx.lineTo(pts[n * 2 - 2]!, pts[n * 2 - 1]!);
}

/** The line of an arrow and its heads: each head is three points (barb, tip, barb). */
export function arrowParts(a: Point, b: Point, width: number, heads: 'none' | 'end' | 'both'): { line: number[]; heads: number[][] } {
  const line = [a.x, a.y, b.x, b.y];
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (heads === 'none' || length < 1) return { line, heads: [] };
  const size = Math.min(Math.max(12, width * 4.5), length * 0.8);
  const head = (tip: Point, from: Point) => {
    const angle = Math.atan2(tip.y - from.y, tip.x - from.x);
    const spread = 0.5;
    return [tip.x - size * Math.cos(angle - spread), tip.y - size * Math.sin(angle - spread), tip.x, tip.y, tip.x - size * Math.cos(angle + spread), tip.y - size * Math.sin(angle + spread)];
  };
  return { line, heads: heads === 'both' ? [head(b, a), head(a, b)] : [head(b, a)] };
}

/** The box that two corner points make; Shift (square) keeps both sides as long as the longer drag. */
export function cornerBox(a: Point, b: Point, square: boolean): Rect {
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  if (square) {
    const m = Math.max(Math.abs(dx), Math.abs(dy));
    dx = Math.sign(dx || 1) * m;
    dy = Math.sign(dy || 1) * m;
  }
  return { x: Math.min(a.x, a.x + dx), y: Math.min(a.y, a.y + dy), w: Math.abs(dx), h: Math.abs(dy) };
}
