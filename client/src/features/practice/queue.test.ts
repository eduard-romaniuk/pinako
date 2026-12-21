import { describe, expect, it } from 'vitest';
import { arrange, randomFlips } from './queue';

/** A repeatable stand-in for Math.random. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

describe('arrange', () => {
  const images = [1, 2, 3, 4, 5];

  it('keeps the order when not random, repeating from the start', () => {
    expect(arrange(images, 3, false)).toEqual([1, 2, 3]);
    expect(arrange(images, 7, false)).toEqual([1, 2, 3, 4, 5, 1, 2]);
  });

  it('uses every image once before any repeats', () => {
    const out = arrange(images, 5, true, seeded(3));
    expect([...out].sort()).toEqual(images);
  });

  it('never shows the same image twice in a row', () => {
    for (let seed = 1; seed < 200; seed++) {
      const out = arrange([1, 2, 3], 30, true, seeded(seed));
      expect(out).toHaveLength(30);
      for (let i = 1; i < out.length; i++) expect(out[i]).not.toBe(out[i - 1]);
    }
  });

  it('handles empty and single sources', () => {
    expect(arrange([], 5, true)).toEqual([]);
    expect(arrange([9], 3, true)).toEqual([9, 9, 9]);
  });
});

describe('randomFlips', () => {
  it('flips nothing when off', () => {
    expect(randomFlips(4, false)).toEqual([false, false, false, false]);
  });
  it('flips about half when on', () => {
    const flips = randomFlips(1000, true, seeded(7));
    const n = flips.filter(Boolean).length;
    expect(n).toBeGreaterThan(400);
    expect(n).toBeLessThan(600);
  });
});
