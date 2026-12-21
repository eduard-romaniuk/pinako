import { describe, expect, it } from 'vitest';
import { edges, edgeStrength, fitWithin, luminance, silhouette } from './pixels';

const rgba = (...px: [number, number, number, number][]) => new Uint8ClampedArray(px.flat());
const grey = (out: Uint8ClampedArray) => Array.from({ length: out.length / 4 }, (_, i) => out[i * 4]);

describe('fitWithin', () => {
  it('keeps small images as they are', () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
  it('scales the long side down to the limit', () => {
    expect(fitWithin(4096, 1024)).toEqual({ width: 2048, height: 512 });
    expect(fitWithin(1000, 3000, 300)).toEqual({ width: 100, height: 300 });
  });
});

describe('luminance', () => {
  it('weighs the channels and treats transparency as white', () => {
    const l = luminance(rgba([255, 255, 255, 255], [0, 0, 0, 255], [0, 255, 0, 255], [0, 0, 0, 0]));
    expect(l[0]).toBeCloseTo(255);
    expect(l[1]).toBe(0);
    expect(l[2]).toBeCloseTo(0.7152 * 255);
    expect(l[3]).toBe(255);
  });
});

describe('silhouette', () => {
  const lum = new Float32Array([10, 100, 200]);
  it('turns pixels below the threshold dark', () => {
    const out = new Uint8ClampedArray(12);
    silhouette(lum, 50, false, out);
    expect(grey(out)).toEqual([20, 20, 240]);
    expect(out[3]).toBe(255);
  });
  it('inverts', () => {
    const out = new Uint8ClampedArray(12);
    silhouette(lum, 50, true, out);
    expect(grey(out)).toEqual([240, 240, 20]);
  });
});

describe('edges', () => {
  // 6 × 3: dark left half, light right half
  const w = 6;
  const h = 3;
  const lum = new Float32Array(Array.from({ length: w * h }, (_, i) => (i % w < 3 ? 0 : 255)));

  it('finds the edge and nothing in flat areas', () => {
    const s = edgeStrength(lum, w, h);
    expect(s[1 * w + 0]).toBe(0); // the image border counts as flat
    expect(s[1 * w + 2]!).toBeGreaterThan(0);
    expect(s[1 * w + 3]!).toBeGreaterThan(0);
    expect(edgeStrength(new Float32Array(w * h).fill(128), w, h).every((v) => v === 0)).toBe(true);
  });
  it('draws dark lines on light paper, or the other way round', () => {
    const s = edgeStrength(lum, w, h);
    const out = new Uint8ClampedArray(w * h * 4);
    edges(s, 100, false, out);
    expect(out[(1 * w + 2) * 4]).toBe(20);
    expect(out[0]).toBe(240);
    edges(s, 100, true, out);
    expect(out[(1 * w + 2) * 4]).toBe(240);
    expect(out[0]).toBe(20);
  });
  it('shows faint edges only at high intensity', () => {
    const faint = new Float32Array([60]);
    const lo = new Uint8ClampedArray(4);
    const hi = new Uint8ClampedArray(4);
    edges(faint, 0, false, lo);
    edges(faint, 100, false, hi);
    expect(lo[0]!).toBeGreaterThan(hi[0]!);
  });
});
