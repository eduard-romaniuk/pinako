import { describe, expect, it } from 'vitest';
import { tagHref } from './tagHref';

describe('tagHref', () => {
  it('opens the artist page for artist tags', () => {
    expect(tagHref('moko_create', 'artist')).toBe('/artist/moko_create');
    expect(tagHref('a/b?c', 'artist')).toBe('/artist/a%2Fb%3Fc');
  });

  it('filters the library by any other tag', () => {
    expect(tagHref('blue_sky', 'general')).toBe('/?q=blue_sky');
    expect(tagHref('some_series', 'series')).toBe('/?q=some_series');
  });
});
