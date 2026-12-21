import { describe, expect, it } from 'vitest';
import { pickSource } from './source';

const item = { type: 'image' as const, thumbnailUrl: 's', largeThumbnailUrl: 'l', previewUrl: 'f' };

describe('pickSource', () => {
  it('uses the size that is sharp enough', () => {
    expect(pickSource(item, 200)).toBe('s');
    expect(pickSource(item, 600)).toBe('l');
    expect(pickSource(item, 2000)).toBe('f');
  });
  it('keeps animations on their thumbnails', () => {
    expect(pickSource({ ...item, type: 'animation' }, 5000)).toBe('l');
  });
  it('falls back to what exists', () => {
    expect(pickSource({ ...item, thumbnailUrl: null }, 100)).toBe('l');
    expect(pickSource({ ...item, largeThumbnailUrl: null }, 600)).toBe('s');
    expect(pickSource({ type: 'image', thumbnailUrl: null, largeThumbnailUrl: null, previewUrl: null }, 100)).toBeNull();
  });
});
