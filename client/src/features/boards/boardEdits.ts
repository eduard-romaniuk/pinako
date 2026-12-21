import { commit as commitRaw, type History } from '@/lib/history';
import { syncArrows } from './shapes';
import type { Tool } from './BoardCanvas';
import { updateElements, type Arrange } from './doc';
import { assignFrames } from './frames';
import { carried, normalise } from './groups';
import type { BoardDoc, BoardElement } from './types';

/** A new undo step, with groups tidied and arrows following their ends. */
export const commit = (h: History<BoardDoc>, next: BoardDoc) => commitRaw(h, syncArrows(normalise(next)));

/** Whether the keys are going somewhere else: a field being typed in, or an open dialog. */
export const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
export const dialogOpen = () => !!document.querySelector('[role="dialog"]:not([aria-modal="false"])');

/** Drawing tools and the shortcut that picks each. */
export const BOARD_TOOLS: [string, Tool][] = [
  ['board.text', 'text'],
  ['board.pen', 'pen'],
  ['board.highlighter', 'highlighter'],
  ['board.eraser', 'eraser'],
  ['board.shape', 'shape'],
  ['board.arrow', 'arrow'],
  ['board.frame', 'frame'],
  ['board.palette', 'palette'],
];
export const ARRANGE: [string, Arrange][] = [
  ['board.forward', 'forward'],
  ['board.backward', 'backward'],
  ['board.front', 'front'],
  ['board.back', 'back'],
];

/** Change elements and tidy frame membership: what is moved or resized by itself may change frame, what a frame carries stays in it. */
export function applyPatches(d: BoardDoc, patches: ReadonlyMap<string, Partial<BoardElement>>): BoardDoc {
  const next = updateElements(d, patches);
  if (![...patches.values()].some((p) => 'x' in p || 'y' in p || 'w' in p || 'h' in p)) return next;
  const frames = next.elements.filter((e) => e.type === 'frame' && patches.has(e.id));
  // a frame that changed size takes in and lets go of elements; one that only moved carries its contents along
  if (frames.some((f) => 'w' in patches.get(f.id)! || 'h' in patches.get(f.id)!)) return assignFrames(next);
  const carriedAlong = carried(next, new Set(frames.map((f) => f.id)));
  return assignFrames(next, new Set([...patches.keys()].filter((id) => !carriedAlong.has(id) || frames.some((f) => f.id === id))));
}
