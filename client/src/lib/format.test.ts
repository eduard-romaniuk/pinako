import { describe, expect, it } from 'vitest';
import { formatAgo, plural } from './format';

const now = Date.parse('2026-12-11T12:00:00Z');
const ago = (ms: number) => new Date(now - ms).toISOString();

describe('formatAgo', () => {
  it('counts minutes, hours and days', () => {
    expect(formatAgo(ago(20_000), now)).toBe('just now');
    expect(formatAgo(ago(5 * 60_000), now)).toBe('5 min ago');
    expect(formatAgo(ago(2 * 3600_000 + 5000), now)).toBe('2 h ago');
    expect(formatAgo(ago(30 * 3600_000), now)).toBe('yesterday');
    expect(formatAgo(ago(3 * 86400_000), now)).toBe('3 days ago');
  });
  it('shows a date after a month', () => {
    expect(formatAgo(ago(60 * 86400_000), now)).toMatch(/2026/);
  });
  it('treats a time in the future as now', () => {
    expect(formatAgo(ago(-5000), now)).toBe('just now');
  });
});

describe('plural', () => {
  it('counts one and many', () => {
    expect(plural(1, 'item')).toBe('1 item');
    expect(plural(2, 'item')).toBe('2 items');
    expect(plural(1200, 'item')).toBe('1,200 items');
    expect(plural(3, 'category', 'categories')).toBe('3 categories');
  });
});
