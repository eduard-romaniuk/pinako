import { describe, expect, it } from 'vitest';
import { addEntry, aliasProblem, bandShares, fromPercent, inBoth, isCategory, keyStatusText, limitsProblem, parsePercent, toPercent } from './settings';

describe('percent', () => {
  it('converts both ways', () => {
    expect(toPercent(0.35)).toBe(35);
    expect(toPercent(0.355)).toBe(35.5);
    expect(fromPercent(35)).toBe(0.35);
    expect(fromPercent(72.5)).toBe(0.725);
  });
  it('reads what people type', () => {
    expect(parsePercent('35 %')).toBe(35);
    expect(parsePercent('35%')).toBe(35);
    expect(parsePercent('12,5')).toBe(12.5);
    expect(parsePercent('')).toBeNull();
    expect(parsePercent('abc')).toBeNull();
  });
});

describe('limitsProblem', () => {
  it('checks range and order', () => {
    expect(limitsProblem(35, 60)).toBeNull();
    expect(limitsProblem(60, 60)).toBeNull();
    expect(limitsProblem(70, 60)).toMatch(/lower than Drop under/);
    expect(limitsProblem(70, 60, 'Ignore under')).toMatch(/Ignore under/);
    expect(limitsProblem(-1, 60)).toMatch(/0 to 100/);
    expect(limitsProblem(null, 60)).toMatch(/number/);
  });
});

describe('bandShares', () => {
  it('splits the bar', () => {
    expect(bandShares({ min: 0.35, confirm: 0.6 })).toEqual({ dropped: 35, review: 25, added: 40 });
  });
});

describe('allow and block lists', () => {
  const cats = ['Background', 'Clothing'];
  it('knows categories', () => {
    expect(isCategory('background', cats)).toBe(true);
    expect(isCategory('simple_background', cats)).toBe(false);
  });
  it('adds once, tags normalised, categories in their case', () => {
    expect(addEntry([], 'Simple background', cats)).toEqual(['simple_background']);
    expect(addEntry([], 'clothing', cats)).toEqual(['Clothing']);
    expect(addEntry(['Clothing'], 'CLOTHING', cats)).toEqual(['Clothing']);
    expect(addEntry(['a'], '  ', cats)).toEqual(['a']);
  });
  it('flags entries in both lists', () => {
    expect([...inBoth(['hat', 'Background'], ['background'])]).toEqual(['background']);
  });
});

describe('aliasProblem', () => {
  it('checks the target name', () => {
    expect(aliasProblem('1girl', 'solo_female', '^\\S+$')).toBeNull();
    expect(aliasProblem('1girl', '', '^\\S+$')).toMatch(/both/);
    expect(aliasProblem('a', 'b:c', '^[^:]+$')).toMatch(/isn't a valid tag name/);
  });
});

describe('keyStatusText', () => {
  const fmt = () => '20 Dec';
  it('shows the last check', () => {
    expect(keyStatusText(false, null, fmt)).toBe('No key');
    expect(keyStatusText(true, null, fmt)).toBe('Key set');
    expect(keyStatusText(true, { checkedAt: 'x', dailyRemaining: 87 }, fmt)).toBe('Key set · checked 20 Dec, 87 searches left today');
  });
});
