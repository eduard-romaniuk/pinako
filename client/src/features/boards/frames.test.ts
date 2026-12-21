import { describe, expect, it } from 'vitest';
import { assignFrames, centreInFrame, fitFrame, frameColours, hasContents, nextFrameName, removeFrames, withAlpha } from './frames';
import { groupElements } from './groups';
import type { BoardDoc, BoardElement } from './types';

const el = (id: string, patch: Partial<BoardElement> = {}): BoardElement => ({ id, type: 'shape', x: 0, y: 0, w: 100, h: 100, rotation: 0, ...patch });
const frame = (id: string, x: number, y: number, w = 500, h = 500, patch: Partial<BoardElement> = {}) => el(id, { type: 'frame', x, y, w, h, ...patch });
const docOf = (...elements: BoardElement[]): BoardDoc => ({ background: 'dots', snap: true, guides: true, elements });
const byId = (d: BoardDoc, id: string) => d.elements.find((e) => e.id === id);

describe('nextFrameName', () => {
  it('counts up and fills gaps', () => {
    expect(nextFrameName(docOf())).toBe('Frame 1');
    expect(nextFrameName(docOf(frame('a', 0, 0, 1, 1, { name: 'Frame 1' }), frame('b', 0, 0, 1, 1, { name: 'Frame 3' })))).toBe('Frame 2');
  });
});

describe('assignFrames', () => {
  it('takes in an element whose middle is inside the frame', () => {
    const d = assignFrames(docOf(frame('f', 0, 0), el('a', { x: 100, y: 100 })));
    expect(byId(d, 'a')!.parent).toBe('f');
  });
  it('leaves out an element with only a corner inside', () => {
    const d = docOf(frame('f', 0, 0), el('a', { x: 480, y: 480 }));
    expect(assignFrames(d)).toBe(d);
  });
  it('lets go of an element dragged out', () => {
    const d = assignFrames(docOf(frame('f', 0, 0), el('a', { x: 900, y: 900, parent: 'f' })), new Set(['a']));
    expect(byId(d, 'a')!.parent).toBeUndefined();
  });
  it('picks the frame in front when they overlap', () => {
    const d = assignFrames(docOf(frame('back', 0, 0), frame('front', 0, 0), el('a', { x: 50, y: 50 })));
    expect(byId(d, 'a')!.parent).toBe('front');
  });
  it('never puts a frame in a frame', () => {
    const d = docOf(frame('f', 0, 0, 900, 900), frame('g', 100, 100, 200, 200));
    expect(assignFrames(d)).toBe(d);
  });
  it('decides for a group as a whole', () => {
    const g = groupElements(docOf(frame('f', 0, 0), el('a', { x: 10, y: 10 }), el('b', { x: 150, y: 10 })), new Set(['a', 'b']));
    const d = assignFrames(g.doc, new Set(['a']));
    expect(byId(d, g.group!)!.parent).toBe('f');
    expect(byId(d, 'a')!.parent).toBe(g.group);
  });
  it('only looks at the elements asked about', () => {
    const d = docOf(frame('f', 0, 0), el('a', { x: 100, y: 100 }), el('b', { x: 100, y: 100 }));
    const r = assignFrames(d, new Set(['a']));
    expect(byId(r, 'a')!.parent).toBe('f');
    expect(byId(r, 'b')!.parent).toBeUndefined();
  });
});

describe('fitFrame', () => {
  it('wraps the contents with some room', () => {
    const d = docOf(frame('f', 0, 0, 2000, 2000), el('a', { x: 300, y: 300, parent: 'f' }), el('b', { x: 500, y: 400, parent: 'f' }));
    expect(byId(fitFrame(d, 'f'), 'f')).toMatchObject({ x: 260, y: 260, w: 380, h: 280 });
  });
  it('leaves an empty frame alone', () => {
    const d = docOf(frame('f', 0, 0));
    expect(fitFrame(d, 'f')).toBe(d);
  });
});

describe('centreInFrame', () => {
  it('brings elements put into a frame from afar to its middle', () => {
    const d = docOf(frame('f', 0, 0, 500, 300), el('a', { x: 2000, y: 2000, parent: 'f' }));
    const r = centreInFrame(d, ['a'], 'f');
    expect(byId(r, 'a')).toMatchObject({ x: 200, y: 100 });
  });
  it('leaves elements that are already over the frame', () => {
    const d = docOf(frame('f', 0, 0, 500, 300), el('a', { x: 10, y: 10, parent: 'f' }));
    expect(centreInFrame(d, ['a'], 'f')).toBe(d);
  });
});

describe('removeFrames', () => {
  const d = docOf(frame('f', 0, 0), el('a', { parent: 'f' }), el('b'));
  it('keeps the contents on the board by default', () => {
    const r = removeFrames(d, new Set(['f']), false);
    expect(r.elements.map((e) => e.id)).toEqual(['a', 'b']);
    expect(byId(r, 'a')!.parent).toBeUndefined();
  });
  it('can delete the contents too', () => {
    expect(removeFrames(d, new Set(['f']), true).elements.map((e) => e.id)).toEqual(['b']);
  });
  it('knows whether a frame has contents', () => {
    expect(hasContents(d, new Set(['f']))).toBe(true);
    expect(hasContents(docOf(frame('f', 0, 0)), new Set(['f']))).toBe(false);
  });
});

describe('colours', () => {
  it('turns a hex colour into rgba', () => {
    expect(withAlpha('#ff8000', 0.5)).toBe('rgba(255, 128, 0, 0.5)');
    expect(withAlpha('red', 0.5)).toBe('red');
  });
  it('tints a frame with its colour, or the theme ink', () => {
    expect(frameColours({ fill: '#3b6fe0' }, '#fff').fill).toBe('rgba(59, 111, 224, 0.16)');
    expect(frameColours({}, '#ffffff').fill).toBe('rgba(255, 255, 255, 0.05)');
  });
});
