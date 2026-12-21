/** Pure rules for the lightbox's position in the list. */

/** The index to move to from `index`, or null at either end of the loaded list. */
export function lightboxStep(index: number, dir: 1 | -1, length: number): number | null {
  const next = index + dir;
  return next >= 0 && next < length ? next : null;
}

/** True when the list should load its next page: the end of what's loaded is near. */
export function lightboxNeedsMore(index: number, length: number, hasMore: boolean): boolean {
  return hasMore && index >= length - 3;
}

/** The text of the position pill, e.g. `9 / 214`. */
export function lightboxPosition(index: number, loaded: number, total?: number): string {
  return `${(index + 1).toLocaleString('en-US')} / ${Math.max(total ?? loaded, loaded).toLocaleString('en-US')}`;
}
