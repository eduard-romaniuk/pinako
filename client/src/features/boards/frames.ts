import { boundsOfAll, shifted } from './doc';
import { carried, centreOf, childMap, descendantIds, isContainer, normalise } from './groups';
import type { BoardDoc, BoardElement, Rect } from './types';

/** Frames: named areas of the board. What sits inside one moves with it. */

export const FRAME_WIDTH = 800;
export const FRAME_HEIGHT = 560;
/** Room a frame keeps around its contents when it is fitted to them. */
export const FRAME_PADDING = 40;

/** "Frame 1", "Frame 2": the first number no frame uses yet. */
export function nextFrameName(doc: Pick<BoardDoc, 'elements'>): string {
  const used = new Set(doc.elements.filter((e) => e.type === 'frame').map((e) => e.name));
  for (let n = 1; ; n++) if (!used.has(`Frame ${n}`)) return `Frame ${n}`;
}

const inside = (f: Rect, p: { x: number; y: number }) => p.x >= f.x && p.x <= f.x + f.w && p.y >= f.y && p.y <= f.y + f.h;

/**
 * Put elements into the frame they are over (the one in front when frames
 * overlap), or take them out of any frame. An element is in a frame when its
 * middle is. Only `only` is looked at when given, otherwise everything is, so
 * resizing a frame can take in and let go of elements. Members of a group are
 * decided by the group. Returns the same document when nothing changed.
 */
export function assignFrames(doc: BoardDoc, only?: ReadonlySet<string>): BoardDoc {
  const frames = doc.elements.filter((e) => e.type === 'frame');
  const byId = new Map(doc.elements.map((e) => [e.id, e]));
  const ids = new Set<string>();
  for (const e of doc.elements) {
    if (e.type === 'frame') continue;
    const inGroup = e.parent !== undefined && byId.get(e.parent)?.type === 'group';
    if (inGroup) {
      // the group decides for its members
      if (only && (only.has(e.id) || only.has(e.parent!))) ids.add(e.parent!);
      continue;
    }
    if (!only || only.has(e.id)) ids.add(e.id);
  }
  const patches = new Map<string, string | undefined>();
  for (const id of ids) {
    const e = byId.get(id)!;
    const c = centreOf(doc, e);
    let found: string | undefined;
    for (let i = frames.length - 1; i >= 0 && !found; i--) if (inside(frames[i]!, c)) found = frames[i]!.id;
    if (found !== e.parent) patches.set(id, found);
  }
  if (!patches.size) return doc;
  return normalise({
    ...doc,
    elements: doc.elements.map((e) => {
      if (!patches.has(e.id)) return e;
      const parent = patches.get(e.id);
      if (parent === undefined) {
        const { parent: _parent, ...rest } = e;
        return rest as BoardElement;
      }
      return { ...e, parent };
    }),
  });
}

/** The area around a frame's contents, or null when it has none. */
export function contentsBox(doc: BoardDoc, frame: string): Rect | null {
  const inside = descendantIds(doc, frame);
  return boundsOfAll(doc.elements.filter((e) => inside.has(e.id) && !isContainer(e)));
}

/** Shrink or grow a frame to its contents, with some room around them. */
export function fitFrame(doc: BoardDoc, frame: string, padding = FRAME_PADDING): BoardDoc {
  const box = contentsBox(doc, frame);
  if (!box) return doc;
  const patch = { x: Math.round(box.x - padding), y: Math.round(box.y - padding), w: Math.round(box.w + 2 * padding), h: Math.round(box.h + 2 * padding) };
  return { ...doc, elements: doc.elements.map((e) => (e.id === frame ? { ...e, ...patch } : e)) };
}

/** Does deleting these leave something inside a frame? */
export function hasContents(doc: BoardDoc, ids: ReadonlySet<string>): boolean {
  const children = childMap(doc);
  return doc.elements.some((e) => ids.has(e.id) && e.type === 'frame' && (children.get(e.id)?.length ?? 0) > 0);
}

/** Delete frames, and their contents too when asked; otherwise the contents stay on the board. */
export function removeFrames(doc: BoardDoc, ids: ReadonlySet<string>, withContents: boolean): BoardDoc {
  const gone = new Set(ids);
  if (withContents) {
    const children = childMap(doc);
    for (const e of doc.elements) if (ids.has(e.id) && e.type === 'frame') for (const d of descendantIds(doc, e.id, children)) gone.add(d);
  }
  if (!doc.elements.some((e) => gone.has(e.id))) return doc;
  return normalise({ ...doc, elements: doc.elements.filter((e) => !gone.has(e.id)) });
}

/** "#rrggbb" with an opacity, as a CSS colour; anything else is returned as it is. */
export function withAlpha(colour: string, alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(colour.trim());
  if (!m) return colour;
  const n = parseInt(m[1]!, 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** How a frame is painted: inside colour and outline. A frame without a colour of its own takes the theme's ink. */
export function frameColours(e: Pick<BoardElement, 'fill'>, ink: string): { fill: string; stroke: string } {
  const base = e.fill ?? ink;
  return { fill: withAlpha(base, e.fill ? 0.16 : 0.05), stroke: withAlpha(base, e.fill ? 0.7 : 0.28) };
}

/** The elements with frames moved to the back, so what is in a frame is drawn over it. Order is otherwise kept. */
export function framesFirst<T extends Pick<BoardElement, 'type'>>(elements: readonly T[]): T[] {
  if (!elements.some((e) => e.type === 'frame')) return elements as T[];
  return [...elements.filter((e) => e.type === 'frame'), ...elements.filter((e) => e.type !== 'frame')];
}

/**
 * After elements are put into a frame from the Layers panel: if they are not over it, bring them
 * to its middle, so that where they are agrees with where they belong.
 */
export function centreInFrame(doc: BoardDoc, ids: readonly string[], frame: string): BoardDoc {
  const f = doc.elements.find((e) => e.id === frame && e.type === 'frame');
  if (!f) return doc;
  const moving = carried(doc, new Set(ids));
  const parts = doc.elements.filter((e) => moving.has(e.id) && !isContainer(e));
  const box = boundsOfAll(parts);
  if (!box) return doc;
  const c = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
  if (inside(f, c)) return doc;
  const dx = Math.round(f.x + f.w / 2 - c.x);
  const dy = Math.round(f.y + f.h / 2 - c.y);
  return normalise({ ...doc, elements: doc.elements.map((e) => (moving.has(e.id) && !isContainer(e) ? shifted(e, dx, dy) : e)) });
}
