import { describe, expect, it } from 'vitest';
import { lightboxNeedsMore, lightboxPosition, lightboxStep } from './lightboxNav';

describe('lightboxStep', () => {
  it('moves within the list', () => {
    expect(lightboxStep(2, 1, 5)).toBe(3);
    expect(lightboxStep(2, -1, 5)).toBe(1);
  });
  it('stops at both ends', () => {
    expect(lightboxStep(0, -1, 5)).toBeNull();
    expect(lightboxStep(4, 1, 5)).toBeNull();
  });
});

describe('lightboxNeedsMore', () => {
  it('asks for more near the end only when there is more', () => {
    expect(lightboxNeedsMore(8, 10, true)).toBe(true);
    expect(lightboxNeedsMore(8, 10, false)).toBe(false);
    expect(lightboxNeedsMore(2, 10, true)).toBe(false);
  });
});

describe('lightboxPosition', () => {
  it('shows position and total', () => {
    expect(lightboxPosition(8, 50, 214)).toBe('9 / 214');
    expect(lightboxPosition(0, 50)).toBe('1 / 50');
    expect(lightboxPosition(1200, 1300, 1000)).toBe('1,201 / 1,300');
  });
});
