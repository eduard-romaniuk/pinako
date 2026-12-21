import { describe, expect, it } from 'vitest';
import { previewTransform } from './preview';

describe('previewTransform', () => {
  it('fits the board and centres it', () => {
    const t = previewTransform({ x: 100, y: 100, w: 1200, h: 600 }, 640, 400, 16);
    expect(t.scale).toBeCloseTo(608 / 1200);
    expect(100 * t.scale + t.x + (1200 * t.scale) / 2).toBeCloseTo(320);
    expect(100 * t.scale + t.y + (600 * t.scale) / 2).toBeCloseTo(200);
  });
  it('limits by the tighter side', () => {
    expect(previewTransform({ x: 0, y: 0, w: 100, h: 1000 }, 640, 400, 0).scale).toBeCloseTo(0.4);
  });
});
