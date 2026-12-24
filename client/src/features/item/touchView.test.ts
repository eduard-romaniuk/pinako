import { describe, expect, it } from 'vitest';
import { doubleTapScale, panView, pinchView, restView, scaleView, swipeStep, type Frame } from './touchView';

// a 1000 × 2000 image in a 400 × 600 box: it fits at 0.3
const f: Frame = { w: 1000, h: 2000, boxW: 400, boxH: 600 };

describe('restView', () => {
  it('centres an image smaller than the box', () => {
    expect(restView({ scale: 0.3, x: -80, y: 40 }, f)).toEqual({ scale: 0.3, x: 50, y: 0 });
  });
  it('leaves no gap beside a larger one', () => {
    expect(restView({ scale: 1, x: 30, y: -5000 }, f)).toEqual({ scale: 1, x: 0, y: -1400 });
  });
});

describe('panView', () => {
  it('stops at the edges', () => {
    expect(panView({ scale: 1, x: -100, y: -100 }, 300, -50, f)).toEqual({ scale: 1, x: 0, y: -150 });
  });
  it('does not jump when it starts beyond an edge', () => {
    expect(panView({ scale: 1, x: 40, y: 0 }, 0, 0, f)).toEqual({ scale: 1, x: 40, y: 0 });
    expect(panView({ scale: 1, x: 40, y: 0 }, -10, 0, f).x).toBe(30);
  });
});

describe('pinchView', () => {
  const start = { scale: 0.3, x: 50, y: 0 };
  it('keeps the image points under the fingers', () => {
    const v = pinchView(start, { x: 200, y: 300, d: 100 }, { x: 220, y: 280, d: 200 }, 0.3, 8);
    expect(v.scale).toBeCloseTo(0.6);
    // the image point that was between the fingers still is
    expect((220 - v.x) / v.scale).toBeCloseTo((200 - start.x) / start.scale);
    expect((280 - v.y) / v.scale).toBeCloseTo((300 - start.y) / start.scale);
  });
  it('resists beyond the limits', () => {
    const v = pinchView(start, { x: 200, y: 300, d: 200 }, { x: 200, y: 300, d: 100 }, 0.3, 8);
    expect(v.scale).toBeLessThan(0.3);
    expect(v.scale).toBeGreaterThan(0.15);
  });
});

it('scaleView keeps the anchor in place', () => {
  const v = scaleView({ scale: 1, x: -100, y: -200 }, 2, 50, 60);
  expect(v).toEqual({ scale: 2, x: -250, y: -460 });
});

describe('doubleTapScale', () => {
  it('switches between the fit and 100%', () => {
    expect(doubleTapScale(0.3, 0.3)).toBe(1);
    expect(doubleTapScale(1, 0.3)).toBe(0.3);
    expect(doubleTapScale(2.4, 0.3)).toBe(0.3);
  });
  it('doubles an image that fits at its own size', () => {
    expect(doubleTapScale(1, 1)).toBe(2);
    expect(doubleTapScale(2, 1)).toBe(1);
  });
});

describe('swipeStep', () => {
  it('goes on a flick or a long drag', () => {
    expect(swipeStep(-60, -0.6, 400, true, true)).toBe(1);
    expect(swipeStep(60, 0.6, 400, true, true)).toBe(-1);
    expect(swipeStep(-160, 0, 400, true, true)).toBe(1);
  });
  it('stays on a short drag, one taken back, or at the end of the list', () => {
    expect(swipeStep(-60, -0.1, 400, true, true)).toBe(0);
    expect(swipeStep(-160, 0.5, 400, true, true)).toBe(0);
    expect(swipeStep(-160, -1, 400, true, false)).toBe(0);
  });
});
