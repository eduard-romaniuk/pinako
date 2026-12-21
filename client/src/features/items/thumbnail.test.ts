import { describe, expect, it } from 'vitest';
import { needsLarge } from './thumbnail';

const big = { width: 3000, height: 2000 };

describe('needsLarge', () => {
  it('keeps the small thumbnail for tiles it covers', () => {
    expect(needsLarge({ w: 300, h: 300 }, big, 1, 600)).toBe(false);
    expect(needsLarge({ w: 600, h: 600 }, big, 1, 600)).toBe(false);
  });

  it('loads the large one past the small size on screen', () => {
    expect(needsLarge({ w: 610, h: 610 }, big, 1, 600)).toBe(true);
    expect(needsLarge({ w: 450, h: 450 }, big, 1.5, 600)).toBe(true);
    expect(needsLarge({ w: 320, h: 320 }, big, 2, 600)).toBe(true);
  });

  it('looks at the shorter side of the drawn image', () => {
    // A wide tile in rows or masonry: the height decides.
    expect(needsLarge({ w: 900, h: 300 }, big, 1, 600)).toBe(false);
    expect(needsLarge({ w: 900, h: 300 }, big, 2.5, 600)).toBe(true);
  });

  it('never for originals no bigger than the small thumbnail', () => {
    expect(needsLarge({ w: 800, h: 800 }, { width: 600, height: 900 }, 2, 600)).toBe(false);
    expect(needsLarge({ w: 800, h: 800 }, { width: 601, height: 900 }, 2, 600)).toBe(true);
  });
});
