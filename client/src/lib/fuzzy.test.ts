import { describe, expect, it } from 'vitest';
import { fuzzyFilter, fuzzyMatch, similarity, wordSimilarity } from './fuzzy';

describe('fuzzyMatch', () => {
  it('ranks tiers', () => {
    expect(fuzzyMatch('fr', 'fr')?.tier).toBe(1);
    expect(fuzzyMatch('fr', 'Frieren')?.tier).toBe(2);
    expect(fuzzyMatch('fr', 'sunset_frame')?.tier).toBe(3);
    expect(fuzzyMatch('fr', 'leafroll')?.tier).toBe(4);
    expect(fuzzyMatch('fr', 'fear_room')?.tier).toBe(5);
    expect(fuzzyMatch('frieran', 'frieren')?.tier).toBe(6);
    expect(fuzzyMatch('xyz', 'frieren')).toBeNull();
  });

  it('highlights letters in order, preferring word starts', () => {
    expect(fuzzyMatch('frn', 'frieren')?.positions).toEqual([0, 1, 6]);
    expect(fuzzyMatch('mki', 'Mockup iPhone')?.positions).toEqual([0, 3, 7]);
    expect(fuzzyMatch('sp', 'sunset patrol')?.positions).toEqual([0, 7]);
  });

  it('keeps short text to the strict tiers', () => {
    expect(fuzzyMatch('b', 'xaxb')?.tier).toBe(4);
    expect(fuzzyMatch('xz', 'yzqx')).toBeNull();
  });

  it('finds a typo inside a longer name', () => {
    expect(fuzzyMatch('patrel', 'sunset_patrol')?.tier).toBe(6);
  });

  it('has no highlight for typos', () => {
    expect(fuzzyMatch('freiren', 'frieren')?.positions).toEqual([]);
  });
});

describe('similarity', () => {
  it('matches pg_trgm on simple words', () => {
    expect(similarity('frieran', 'frieren')).toBeCloseTo(5 / 11);
    expect(similarity('abc', 'abc')).toBe(1);
    expect(wordSimilarity('patrel', 'sunset_patrol')).toBeCloseTo(4 / 7);
    expect(wordSimilarity('mountian', 'mountain')).toBeCloseTo(5 / 9);
  });
});

describe('fuzzyFilter', () => {
  it('sorts by tier then score, keeping order for ties', () => {
    const names = ['leafroll', 'sunset_frame', 'Frieren', 'fear_room', 'other', 'fr'];
    expect(fuzzyFilter(names, 'fr', (n) => n).map((r) => r.item)).toEqual(['fr', 'Frieren', 'sunset_frame', 'leafroll', 'fear_room']);
  });
});
