import { describe, expect, it } from 'vitest';
import { ellipsize } from './drawing';

// every character is 10 units wide
const ctx = { measureText: (t: string) => ({ width: t.length * 10 }) as TextMetrics };

describe('ellipsize', () => {
  it('keeps text that fits', () => {
    expect(ellipsize(ctx, 'Sunset', 60)).toBe('Sunset');
  });
  it('cuts long text and ends it with an ellipsis', () => {
    expect(ellipsize(ctx, 'Sunset study', 60)).toBe('Sunse…');
    expect(ellipsize(ctx, 'Sunset study', 75)).toBe('Sunset…');
  });
  it('drops a space before the ellipsis', () => {
    expect(ellipsize(ctx, 'Sunset study', 80)).toBe('Sunset…');
  });
  it('gives nothing when not even one letter fits', () => {
    expect(ellipsize(ctx, 'Sunset', 15)).toBe('');
    expect(ellipsize(ctx, 'Sunset', 0)).toBe('');
  });
});
