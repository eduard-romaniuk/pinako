import { describe, expect, it } from 'vitest';
import { COLOR_FORMATS, formatColor } from './colorFormats';

describe('formatColor', () => {
  it('formats a red', () => {
    const out = COLOR_FORMATS.map((f) => formatColor('#B23A3A', f));
    expect(out).toEqual([
      '#b23a3a',
      'rgb(178, 58, 58)',
      'rgba(178, 58, 58, 1)',
      'hsl(0, 51%, 46%)',
      'hsv(0, 67%, 70%)',
      'hwb(0 23% 30%)',
      'cmyk(0%, 67%, 67%, 30%)',
    ]);
  });

  it('formats a blue', () => {
    expect(formatColor('#3b6fe0', 'HSL')).toBe('hsl(221, 73%, 55%)');
    expect(formatColor('#3b6fe0', 'HSV')).toBe('hsv(221, 74%, 88%)');
    expect(formatColor('#3b6fe0', 'HWB')).toBe('hwb(221 23% 12%)');
    expect(formatColor('#3b6fe0', 'CMYK')).toBe('cmyk(74%, 50%, 0%, 12%)');
  });

  it('handles black, white and greys', () => {
    expect(formatColor('#000000', 'CMYK')).toBe('cmyk(0%, 0%, 0%, 100%)');
    expect(formatColor('#000000', 'HSL')).toBe('hsl(0, 0%, 0%)');
    expect(formatColor('#ffffff', 'HSV')).toBe('hsv(0, 0%, 100%)');
    expect(formatColor('#808080', 'HWB')).toBe('hwb(0 50% 50%)');
  });

  it('keeps the hue in 0 to 359', () => {
    expect(formatColor('#ff0001', 'HSL')).toBe('hsl(360, 100%, 50%)'.replace('360', '0'));
  });
});
