import { describe, expect, it } from 'vitest';
import { pickedTagToken, removeTagWord, tagWordAt } from './autocomplete';

describe('tagWordAt', () => {
  it('finds the word under the caret', () => {
    expect(tagWordAt('frn', 3)).toMatchObject({ start: 0, end: 3, q: 'frn' });
    expect(tagWordAt('cat frn dog', 5)).toMatchObject({ start: 4, end: 7, q: 'frn' });
  });

  it('keeps exclusion and type prefixes', () => {
    expect(tagWordAt('-artist:frn', 11)).toMatchObject({ negate: '-', prefix: 'artist:', q: 'artist:frn' });
  });

  it('skips other filters, wildcards and empty words', () => {
    expect(tagWordAt('ext:png', 7)).toBeNull();
    expect(tagWordAt('fr*', 3)).toBeNull();
    expect(tagWordAt('cat ', 4)).toBeNull();
    expect(tagWordAt('-', 1)).toBeNull();
    expect(tagWordAt('artist:', 7)).toBeNull();
  });
});

describe('pickedTagToken', () => {
  it('keeps exclusion but not the type prefix', () => {
    expect(pickedTagToken(tagWordAt('-artist:frn', 11)!, 'frieren')).toBe('-frieren');
    expect(pickedTagToken(tagWordAt('frn', 3)!, 'frieren')).toBe('frieren');
  });

  it('escapes special characters in the name', () => {
    expect(pickedTagToken(tagWordAt('re', 2)!, 're:zero')).toBe('re\\:zero');
  });
});

describe('removeTagWord', () => {
  const remove = (v: string, caret: number) => removeTagWord(v, tagWordAt(v, caret)!);

  it('clears the box when the word was all there was', () => {
    expect(remove('rai', 3)).toEqual({ value: '', caret: 0 });
    expect(remove('  rai ', 5)).toEqual({ value: '', caret: 0 });
  });

  it('keeps the other text with the caret where the word was', () => {
    expect(remove('sunset rai', 10)).toEqual({ value: 'sunset ', caret: 7 });
    expect(remove('rai sunset', 3)).toEqual({ value: 'sunset', caret: 0 });
    expect(remove('cat rai dog', 7)).toEqual({ value: 'cat dog', caret: 4 });
  });
});
