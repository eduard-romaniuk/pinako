import type { Rect } from './types';

/** Snapping while dragging: to the board's grid and to other elements' edges and centres. */

/** The grid step, the same as the dots and lines of the background. */
export const GRID = 20;
/** How close (in screen pixels) an edge or centre must come to another to snap to it. */
export const SNAP_DISTANCE = 6;

/** A thin line showing what an edge or centre snapped to: vertical at x = `at` (axis 'x') or horizontal at y = `at`. */
export interface Guide {
  axis: 'x' | 'y';
  at: number;
  from: number;
  to: number;
}

export interface SnapOptions {
  /** Snap the box's top-left corner to this grid step; null for none. */
  grid: number | null;
  /** Snap to the edges and centres of `others`. */
  guides: boolean;
  /** How close counts, in board units. */
  threshold: number;
}

/** Left, centre and right (or top, middle and bottom) of a box along one axis. */
const stops = (r: Rect, axis: 'x' | 'y') => (axis === 'x' ? [r.x, r.x + r.w / 2, r.x + r.w] : [r.y, r.y + r.h / 2, r.y + r.h]);

function snapAxis(box: Rect, others: readonly Rect[], axis: 'x' | 'y', opts: SnapOptions): { d: number; lines: Guide[] } {
  const own = stops(box, axis);
  if (opts.guides && others.length) {
    let best = Infinity;
    for (const o of others) for (const t of stops(o, axis)) for (const s of own) if (Math.abs(t - s) < Math.abs(best)) best = t - s;
    if (Math.abs(best) <= opts.threshold) {
      // every line the moved box now lines up with, drawn across both boxes
      const moved = own.map((s) => s + best);
      const lines = new Map<number, Guide>();
      const cross = axis === 'x' ? (r: Rect) => [r.y, r.y + r.h] : (r: Rect) => [r.x, r.x + r.w];
      const [b0, b1] = cross(axis === 'x' ? { ...box, x: box.x + best } : { ...box, y: box.y + best }) as [number, number];
      for (const o of others) {
        for (const t of stops(o, axis)) {
          if (!moved.some((m) => Math.abs(m - t) < 0.01)) continue;
          const [o0, o1] = cross(o) as [number, number];
          const key = Math.round(t * 100) / 100;
          const g = lines.get(key) ?? { axis, at: t, from: b0, to: b1 };
          lines.set(key, { ...g, from: Math.min(g.from, o0), to: Math.max(g.to, o1) });
        }
      }
      return { d: best, lines: [...lines.values()] };
    }
  }
  if (opts.grid) {
    const start = own[0]!;
    return { d: Math.round(start / opts.grid) * opts.grid - start, lines: [] };
  }
  return { d: 0, lines: [] };
}

/**
 * How far to nudge a box being dragged so it snaps, and the guide lines to
 * show. Each axis snaps on its own: to the nearest edge or centre of another
 * box when one is close enough, otherwise to the grid.
 */
export function snapBox(box: Rect, others: readonly Rect[], opts: SnapOptions): { dx: number; dy: number; guides: Guide[] } {
  const x = snapAxis(box, others, 'x', opts);
  const y = snapAxis(box, others, 'y', opts);
  return { dx: x.d, dy: y.d, guides: [...x.lines, ...y.lines] };
}

/** An angle as shown while turning: −180 to 180, to a tenth of a degree. */
export function shownAngle(rotation: number): number {
  const a = ((((rotation + 180) % 360) + 360) % 360) - 180;
  const r = Math.round(a * 10) / 10;
  return r === -180 ? 180 : r === 0 ? 0 : r;
}
