import { describe, expect, it } from 'vitest';
import { formatClock, formatDuration, formatTotal, parseDuration } from './duration';

describe('parseDuration', () => {
  it.each([
    ['30s', 30],
    ['30 s', 30],
    ['45 sec', 45],
    ['1 hr 30 min', 5400],
    ['2', 120],
    ['0.5', 30],
    ['0,5 min', 30],
    ['2 min', 120],
    ['1m30s', 90],
    ['1 min 30 s', 90],
    ['1:30', 90],
    ['1:00:00', 3600],
    ['1h', 3600],
    ['1 h 15 min', 4500],
  ])('reads %s', (text, seconds) => expect(parseDuration(text)).toBe(seconds));

  it.each(['', 'abc', '0', '0 s', '2 weeks', '1:75', '-3', '5 s x'])('rejects %j', (text) => expect(parseDuration(text)).toBeNull());
});

describe('formatting', () => {
  it('writes short times', () => {
    expect(formatDuration(30)).toBe('30 sec');
    expect(formatDuration(120)).toBe('2 min');
    expect(formatDuration(90)).toBe('1 min 30 sec');
    expect(formatDuration(4500)).toBe('1 hr 15 min');
  });
  it('rounds totals to minutes', () => {
    expect(formatTotal(42)).toBe('42 sec');
    expect(formatTotal(2170)).toBe('36 min');
    expect(formatTotal(4330)).toBe('1 hr 12 min');
  });
  it('writes the clock', () => {
    expect(formatClock(23.7)).toBe('0:23');
    expect(formatClock(725)).toBe('12:05');
    expect(formatClock(3900)).toBe('1:05:00');
  });
});
