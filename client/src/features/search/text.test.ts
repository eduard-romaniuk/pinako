import { describe, expect, it } from 'vitest';
import { boxWords, filterTokens, sameWords, textToken, textWords, withText } from './text';

describe('text tokens', () => {
  it('round-trips words, escaping backslashes', () => {
    const tokens = withText(['ext:png', 'text:old'], ['dragon', 'a\\b']);
    expect(tokens).toEqual(['ext:png', 'text:dragon', 'text:a\\\\b']);
    expect(textWords(tokens)).toEqual(['dragon', 'a\\b']);
    expect(textToken('50%')).toBe('text:50%');
  });

  it('keeps excluded text as a filter', () => {
    expect(filterTokens(['text:a', '-text:b', 'cat'])).toEqual(['-text:b', 'cat']);
    expect(textWords(['-text:b'])).toEqual([]);
  });

  it('compares words ignoring case', () => {
    expect(sameWords(['Dragon'], ['dragon'])).toBe(true);
    expect(sameWords(['dragon'], ['dragon', 'x'])).toBe(false);
  });
});

describe('boxWords', () => {
  it('reads everything typed as plain text, syntax included', () => {
    expect(boxWords('  -cat artist:frn  sort:date ')).toEqual(['-cat', 'artist:frn', 'sort:date']);
    expect(boxWords('')).toEqual([]);
  });
});
