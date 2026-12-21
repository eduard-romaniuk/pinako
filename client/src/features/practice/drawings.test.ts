import { describe, expect, it } from 'vitest';
import type { PracticeDrawing } from './api';
import { assignFiles, drawingsText, splitDrawings, withDrawing } from './drawings';

const files = (...names: string[]) => names.map((name) => ({ name }));
const plan = (r: ReturnType<typeof assignFiles>) => r.assigned.map((a) => `${a.file.name}>${a.position}`);

describe('assignFiles', () => {
  it('gives one file to the chosen pose, even when it has a drawing', () => {
    expect(plan(assignFiles(files('a.jpg'), 2, 5, new Set([2])))).toEqual(['a.jpg>2']);
  });
  it('goes by file name, with numbers in order', () => {
    expect(plan(assignFiles(files('10.jpg', '2.jpg', '1.jpg'), 0, 5, new Set()))).toEqual(['1.jpg>0', '2.jpg>1', '10.jpg>2']);
  });
  it('skips later poses that have a drawing', () => {
    expect(plan(assignFiles(files('a', 'b', 'c'), 1, 6, new Set([2, 4])))).toEqual(['a>1', 'b>3', 'c>5']);
  });
  it('counts the files that no pose is left for', () => {
    const r = assignFiles(files('a', 'b', 'c'), 3, 5, new Set([4]));
    expect(plan(r)).toEqual(['a>3']);
    expect(r.left).toBe(2);
  });
});

const drawing = (id: number, position: number | null, url = 'x') => ({ id, position, url }) as PracticeDrawing;

describe('drawings of a session', () => {
  it('splits poses and pages', () => {
    const { byPose, pages } = splitDrawings([drawing(1, 0), drawing(2, 3), drawing(3, null)]);
    expect([...byPose.keys()]).toEqual([0, 3]);
    expect(pages.map((d) => d.id)).toEqual([3]);
  });
  it('replaces a drawing that is already there', () => {
    expect(withDrawing([drawing(1, 0, 'old'), drawing(2, 1)], drawing(1, 0, 'new')).map((d) => d.url)).toEqual(['x', 'new']);
  });
  it('says how many there are', () => {
    expect(drawingsText(0, 0)).toBeNull();
    expect(drawingsText(1, 0)).toBe('1 drawing');
    expect(drawingsText(5, 1)).toBe('5 drawings · 1 page');
    expect(drawingsText(0, 2)).toBe('2 pages');
  });
});
