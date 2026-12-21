import { describe, expect, it } from 'vitest';
import { anchorScroll, centreScroll, clampZoom, fitScale, fromSlider, mapSize, offset, percent, stepZoom, toSlider, visibleSpan, wheelFactor, wheelPixels, ZOOM_MAX, ZOOM_MIN } from './zoom';

describe('fitScale', () => {
  it('fits one side and never scales up', () => {
    expect(fitScale('width', 2000, 1000, 1000, 500)).toBe(0.5);
    expect(fitScale('height', 2000, 1000, 1000, 250)).toBe(0.25);
    expect(fitScale('width', 500, 500, 1000, 1000)).toBe(1);
    expect(fitScale('original', 4000, 4000, 100, 100)).toBe(1);
  });
  it('fits the whole image in fullscreen', () => {
    expect(fitScale('full', 2000, 4000, 1000, 1000)).toBe(0.25);
  });
  it('is 1 before the viewer is measured', () => {
    expect(fitScale('width', 2000, 1000, 0, 0)).toBe(1);
  });
});

describe('zoom steps', () => {
  it('clamps', () => {
    expect(clampZoom(100)).toBe(ZOOM_MAX);
    expect(clampZoom(0)).toBe(ZOOM_MIN);
  });
  it('lands on 100% when a step passes it', () => {
    expect(stepZoom(0.9, 1)).toBe(1);
    expect(stepZoom(1.1, -1)).toBe(1);
    expect(stepZoom(1, 1)).toBe(1.25);
    expect(stepZoom(ZOOM_MAX, 1)).toBe(ZOOM_MAX);
  });
  it('zooms in on wheel up, about 10% per notch', () => {
    expect(wheelFactor(-100)).toBeCloseTo(1.105, 3);
    expect(wheelFactor(100)).toBeLessThan(1);
    expect(wheelFactor(-10000)).toBe(wheelFactor(-300));
  });
  it('turns lines and pages into pixels', () => {
    expect(wheelPixels(3, 1)).toBe(48);
    expect(wheelPixels(1, 2)).toBe(400);
    expect(wheelPixels(5, 0)).toBe(5);
  });
  it('slider round-trips on a log scale', () => {
    expect(fromSlider(toSlider(2))).toBeCloseTo(2);
    expect(percent(1.234)).toBe('123%');
  });
});

describe('scroll maths', () => {
  it('centres a small image', () => {
    expect(offset(200, 1000)).toBe(400);
    expect(offset(2000, 1000)).toBe(0);
  });
  it('keeps the point under the cursor in place', () => {
    // 1000 px image in a 500 px box, scrolled 200; cursor at 100 → image point 300 (0.3).
    const next = anchorScroll(200, 100, 1000, 2000, 500);
    expect(next).toBe(500); // 0.3 × 2000 − 100
  });
  it('anchors from a centred (smaller) image', () => {
    // 400 px image centred in 1000 px: starts at 300. Cursor at 500 → middle of image.
    expect(anchorScroll(0, 500, 400, 2000, 1000)).toBe(500);
  });
  it('centres the view on a point', () => {
    expect(centreScroll(0.5, 2000, 500)).toBe(750);
    expect(centreScroll(0, 2000, 500)).toBe(0);
  });
  it('gives the visible span', () => {
    expect(visibleSpan(500, 2000, 500)).toEqual([0.25, 0.25]);
    expect(visibleSpan(0, 400, 1000)).toEqual([0, 1]);
  });
  it('fits the map into its corner', () => {
    expect(mapSize(4000, 1000)).toEqual({ w: 176, h: 44 });
    expect(mapSize(1000, 4000)).toEqual({ w: 33, h: 132 });
  });
});
