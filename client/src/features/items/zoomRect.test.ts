import { describe, expect, it } from 'vitest';
import { zoomRect } from './zoomRect';

const view = { width: 1000, height: 800 };
const tile = { x: 100, y: 100, w: 200, h: 200 };

describe('zoomRect', () => {
  it('fits a tall image to the window height', () => {
    const r = zoomRect(tile, { width: 1000, height: 4000 }, view);
    expect(r.h).toBe(752);
    expect(r.w).toBe(188);
  });

  it('fits a wide image to the window width', () => {
    const r = zoomRect(tile, { width: 8000, height: 1000 }, view);
    expect(r.w).toBe(952);
    expect(r.h).toBe(119);
    expect(r.x).toBe(24);
  });

  it('never scales a small image past its natural size', () => {
    const r = zoomRect(tile, { width: 120, height: 90 }, view);
    expect(r).toEqual({ x: 140, y: 155, w: 120, h: 90 });
  });

  it('centres on the tile when there is room', () => {
    const r = zoomRect({ x: 400, y: 300, w: 200, h: 200 }, { width: 300, height: 300 }, view);
    expect(r).toEqual({ x: 350, y: 250, w: 300, h: 300 });
  });

  it('keeps the preview inside the window', () => {
    const r = zoomRect({ x: 900, y: 700, w: 100, h: 100 }, { width: 400, height: 400 }, view);
    expect(r).toEqual({ x: 576, y: 376, w: 400, h: 400 });
    const l = zoomRect({ x: -50, y: -50, w: 100, h: 100 }, { width: 400, height: 400 }, view);
    expect(l).toEqual({ x: 24, y: 24, w: 400, h: 400 });
  });
});
