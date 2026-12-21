/** The user's own drawings of a past session: which pose gets which file, and what they add up to. */
import type { PracticeDrawing } from './api';

/** What the server takes; browsers don't always know the type of HEIC files, so they go by name too. */
export const DRAWING_ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,.heic,.heif';

const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** Files in name order, "2.jpg" before "10.jpg". */
export const sortFiles = <T extends { name: string }>(files: T[]): T[] => [...files].sort((a, b) => byName.compare(a.name, b.name));

/**
 * Spreads files over the poses from `start` on, in name order: `start` takes
 * the first, the next ones go to poses without a drawing. `left` counts the
 * files no pose was left for.
 */
export function assignFiles<T extends { name: string }>(files: T[], start: number, poses: number, taken: Set<number>): { assigned: { file: T; position: number }[]; left: number } {
  const assigned: { file: T; position: number }[] = [];
  const queue = sortFiles(files);
  for (let position = start; position < poses && assigned.length < queue.length; position++) {
    if (position !== start && taken.has(position)) continue;
    assigned.push({ file: queue[assigned.length]!, position });
  }
  return { assigned, left: queue.length - assigned.length };
}

/** "5 drawings · 1 page", or null when there are none. */
export function drawingsText(drawings: number, pages: number): string | null {
  const parts = [];
  if (drawings) parts.push(drawings === 1 ? '1 drawing' : `${drawings} drawings`);
  if (pages) parts.push(pages === 1 ? '1 page' : `${pages} pages`);
  return parts.length ? parts.join(' · ') : null;
}

/** The drawing of each pose, by position, and the sketchbook pages. */
export function splitDrawings(drawings: PracticeDrawing[]): { byPose: Map<number, PracticeDrawing>; pages: PracticeDrawing[] } {
  const byPose = new Map<number, PracticeDrawing>();
  const pages: PracticeDrawing[] = [];
  for (const d of drawings) {
    if (d.position === null) pages.push(d);
    else byPose.set(d.position, d);
  }
  return { byPose, pages };
}

/** The list with `drawing` in it, in place of the one it replaces. */
export const withDrawing = (drawings: PracticeDrawing[], drawing: PracticeDrawing): PracticeDrawing[] => [...drawings.filter((d) => d.id !== drawing.id), drawing];
