import { describe, expect, it } from 'vitest';
import { hexToHsv, hexToOklch, hsvToHex, normalizeHex, oklchToHex } from './color';

describe('color', () => {
  it('normalizes hex colours', () => {
    expect(normalizeHex('#ABC')).toBe('#aabbcc');
    expect(normalizeHex('3b6fe0')).toBe('#3b6fe0');
    expect(normalizeHex('red')).toBeNull();
    expect(normalizeHex('#12345')).toBeNull();
  });

  it('round-trips through HSV', () => {
    for (const hex of ['#3b6fe0', '#e5484d', '#000000', '#ffffff', '#30a46c']) {
      expect(hsvToHex(hexToHsv(hex))).toBe(hex);
    }
  });

  it('round-trips through OKLCH', () => {
    for (const hex of ['#3b6fe0', '#e5484d', '#000000', '#ffffff', '#30a46c', '#808080']) {
      expect(oklchToHex(hexToOklch(hex))).toBe(hex);
    }
  });

  it('reads OKLCH lightness and hue', () => {
    expect(hexToOklch('#ffffff').l).toBeCloseTo(1, 3);
    expect(hexToOklch('#000000').l).toBeCloseTo(0, 3);
    expect(hexToOklch('#ff0000').h).toBeCloseTo(29.2, 0);
  });

  it('brings out-of-gamut OKLCH colours into sRGB', () => {
    const hex = oklchToHex({ l: 0.9, c: 0.4, h: 260 });
    expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    expect(hexToOklch(hex).l).toBeCloseTo(0.9, 1);
  });
});
