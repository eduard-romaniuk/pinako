export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Sized {
  width: number;
  height: number;
}

export interface Layout {
  boxes: Box[];
  height: number;
}

/** Range and step of the tile size slider, in px. */
export const SIZE_MIN = 110;
export const SIZE_MAX = 600;
export const SIZE_STEP = 10;

/** Column limits for Ctrl + wheel and Ctrl+=/- in grid and masonry. */
export const COLS_MIN = 2;
export const COLS_MAX = 15;

const ratio = (s: Sized) => (s.width > 0 && s.height > 0 ? s.width / s.height : 1);

/** How many columns of at least `size` px fit in `width`. */
/** The space between tiles (Darkroom: tight, borderless tiles). */
export const TILE_GAP = 4;

/** The phone's tile size is a number of columns, held upright. */
export const PHONE_COLS_MIN = 1;
export const PHONE_COLS_MAX = 4;

/** Columns on the phone layout: the chosen number upright, half as many again sideways (2 and 3 by default). */
export const phoneColumns = (upright: number, landscape: boolean) => (landscape ? Math.round(upright * 1.5) : upright);

export function columnsFor(width: number, size: number, gap: number): number {
  return Math.max(1, Math.floor((width + gap) / (size + gap)));
}

/**
 * The tile size one step bigger (`dir` 1) or smaller (`dir` -1). Grid and
 * masonry step one column at a time, between COLS_MIN and COLS_MAX; rows
 * have no columns and step by one slider step. Always within the slider range.
 */
export function stepSize(kind: LayoutKind, width: number, size: number, dir: 1 | -1, gap = 8): number {
  const clamp = (v: number) => Math.min(SIZE_MAX, Math.max(SIZE_MIN, v));
  if (kind === 'rows' || width <= 0) return clamp(size + dir * SIZE_STEP);
  const cols = columnsFor(width, size, gap);
  const target = Math.min(COLS_MAX, Math.max(COLS_MIN, cols - dir));
  if (target === cols && cols >= COLS_MIN && cols <= COLS_MAX) return size;
  // The largest size that still gives exactly `target` columns.
  return clamp(Math.floor((width + gap) / target - gap));
}

/** Square cells, as many columns of at least `size` px as fit. */
export function gridLayout(items: Sized[], width: number, size: number, gap: number, cols = columnsFor(width, size, gap)): Layout {
  const cell = (width - gap * (cols - 1)) / cols;
  const boxes = items.map((_, i) => ({
    x: (i % cols) * (cell + gap),
    y: Math.floor(i / cols) * (cell + gap),
    w: cell,
    h: cell,
  }));
  const rows = Math.ceil(items.length / cols);
  return { boxes, height: rows ? rows * cell + (rows - 1) * gap : 0 };
}

/**
 * Equal-width columns; each item goes to the shortest column so the reading
 * order stays roughly left to right, top to bottom.
 */
export function masonryLayout(items: Sized[], width: number, size: number, gap: number, cols = columnsFor(width, size, gap)): Layout {
  const colW = (width - gap * (cols - 1)) / cols;
  const heights = new Array<number>(cols).fill(0);
  const boxes = items.map((it) => {
    let c = 0;
    for (let k = 1; k < cols; k++) if (heights[k]! < heights[c]! - 0.5) c = k;
    const h = colW / ratio(it);
    const box = { x: c * (colW + gap), y: heights[c]!, w: colW, h };
    heights[c] = heights[c]! + h + gap;
    return box;
  });
  return { boxes, height: Math.max(0, Math.max(...heights) - gap) };
}

/**
 * Justified rows of equal height around `size` px; each row is scaled to
 * fill the width exactly. The last row keeps the target height. With
 * `perRow` each row holds that many items instead, whatever its height.
 */
export function rowsLayout(items: Sized[], width: number, size: number, gap: number, perRow?: number): Layout {
  const boxes: Box[] = [];
  let y = 0;
  let row: number[] = [];
  let sum = 0;
  const flush = (last: boolean) => {
    if (!row.length) return;
    const avail = width - gap * (row.length - 1);
    let h = avail / sum;
    if (last && h > size * 1.25) h = size;
    let x = 0;
    for (const i of row) {
      const w = h * ratio(items[i]!);
      boxes[i] = { x, y, w, h };
      x += w + gap;
    }
    y += h + gap;
    row = [];
    sum = 0;
  };
  items.forEach((it, i) => {
    row.push(i);
    sum += ratio(it);
    if (perRow ? row.length === perRow : (width - gap * (row.length - 1)) / sum <= size) flush(false);
  });
  flush(true);
  return { boxes, height: Math.max(0, y - gap) };
}

/** Row height of the List layout, in px. */
export const LIST_ROW = 44;

/** One full-width row per item, no gaps. */
export function listLayout(items: Sized[], width: number): Layout {
  const boxes = items.map((_, i) => ({ x: 0, y: i * LIST_ROW, w: width, h: LIST_ROW }));
  return { boxes, height: items.length * LIST_ROW };
}

export type LayoutKind = 'grid' | 'rows' | 'masonry' | 'list';

/** `cols` fixes the number of tiles across, in place of the one that follows from `size`. */
export function layout(kind: LayoutKind, items: Sized[], width: number, size: number, gap = 8, cols?: number): Layout {
  if (width <= 0) return { boxes: [], height: 0 };
  if (cols) size = (width - gap * (cols - 1)) / cols;
  if (kind === 'grid') return gridLayout(items, width, size, gap, cols);
  if (kind === 'rows') return rowsLayout(items, width, size, gap, cols);
  if (kind === 'list') return listLayout(items, width);
  return masonryLayout(items, width, size, gap, cols);
}
