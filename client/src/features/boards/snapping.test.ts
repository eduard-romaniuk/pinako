import { describe, expect, it } from 'vitest';
import { shownAngle, snapBox } from './snapping';

const box = (x: number, y: number, w = 100, h = 100) => ({ x, y, w, h });
const both = { grid: 20, guides: true, threshold: 6 };

describe('snapBox', () => {
  it('snaps the top-left corner to the grid when nothing is near', () => {
    expect(snapBox(box(33, 47), [], both)).toMatchObject({ dx: 7, dy: -7, guides: [] });
  });
  it('leaves the box alone with grid and guides off', () => {
    expect(snapBox(box(33, 47), [box(35, 500)], { grid: null, guides: false, threshold: 6 })).toMatchObject({ dx: 0, dy: 0 });
  });
  it('lines an edge up with a nearby edge and shows a guide across both', () => {
    const r = snapBox(box(203, 300), [box(100, 0)], both);
    expect(r.dx).toBe(-3); // left edge onto the other's right edge
    expect(r.guides).toEqual([{ axis: 'x', at: 200, from: 0, to: 400 }]);
    expect(r.dy).toBe(0); // y has nothing near: grid
  });
  it('lines up centres', () => {
    const r = snapBox(box(0, 104, 100, 40), [box(300, 100, 100, 50)], { ...both, grid: null });
    expect(r.dy).toBe(1); // middle 124 -> 125
    expect(r.guides[0]).toMatchObject({ axis: 'y', at: 125 });
  });
  it('takes the closest of several stops', () => {
    expect(snapBox(box(97, 500), [box(0, 0), box(105, 900)], both).dx).toBe(3);
  });
  it('ignores stops further than the threshold and falls back to the grid', () => {
    expect(snapBox(box(205, 0), [box(0, 0)], both).dx).toBe(-5);
    expect(snapBox(box(211, 0), [box(0, 0)], { ...both, grid: null }).dx).toBe(0);
  });
});

describe('shownAngle', () => {
  it('shows −180 to 180 to a tenth of a degree', () => {
    expect(shownAngle(45)).toBe(45);
    expect(shownAngle(270)).toBe(-90);
    expect(shownAngle(-450.04)).toBe(-90);
    expect(shownAngle(180)).toBe(180);
    expect(shownAngle(-180)).toBe(180);
    expect(shownAngle(359.99)).toBe(0);
    expect(shownAngle(12.345)).toBe(12.3);
  });
});
