import type { BoardItem } from './types';

/** Longest side (device px) up to which the small thumbnail is sharp enough. */
export const SMALL_MAX = 300;
/** … and the large thumbnail. Above that the item's own image is drawn. */
export const LARGE_MAX = 1100;

type Sources = Pick<BoardItem, 'type' | 'thumbnailUrl' | 'largeThumbnailUrl' | 'previewUrl'>;

/**
 * The image to draw for an item shown `px` device pixels wide on its long
 * side. Animated items stay on their (still) thumbnails.
 */
export function pickSource(item: Sources, px: number): string | null {
  const full = item.type === 'image' ? item.previewUrl : null;
  const order = px <= SMALL_MAX ? [item.thumbnailUrl, item.largeThumbnailUrl, full] : px <= LARGE_MAX || !full ? [item.largeThumbnailUrl, item.thumbnailUrl, full] : [full, item.largeThumbnailUrl, item.thumbnailUrl];
  return order.find((u) => !!u) ?? null;
}
