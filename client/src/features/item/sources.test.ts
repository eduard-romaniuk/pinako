import { describe, expect, it } from 'vitest';
import { isLink, normalizeSource, replaceSource, sourceLabel, splitSources } from './sources';

describe('normalizeSource', () => {
  it('adds https:// to a bare address', () => {
    expect(normalizeSource(' pixiv.net/artworks/1 ')).toBe('https://pixiv.net/artworks/1');
    expect(normalizeSource('artist.tumblr.com')).toBe('https://artist.tumblr.com');
  });
  it('leaves links and plain text alone', () => {
    expect(normalizeSource('http://a.example/1')).toBe('http://a.example/1');
    expect(normalizeSource('Artbook,  page 12')).toBe('Artbook, page 12');
    expect(normalizeSource('scan_01.png')).toBe('scan_01.png');
    expect(normalizeSource('cover.png')).toBe('cover.png');
    expect(normalizeSource('vol.2')).toBe('vol.2');
  });
});

describe('splitSources', () => {
  it('splits lines, and links on one line', () => {
    expect(splitSources('https://a.example/1 https://b.example/2\r\nArtbook, page 12\n\n')).toEqual([
      'https://a.example/1',
      'https://b.example/2',
      'Artbook, page 12',
    ]);
  });
  it('keeps text with a link in it together', () => {
    expect(splitSources('see https://a.example/1')).toEqual(['see https://a.example/1']);
  });
  it('drops repeats and blank text', () => {
    expect(splitSources('a.example/1\nhttps://a.example/1')).toEqual(['https://a.example/1']);
    expect(splitSources('  \n ')).toEqual([]);
  });
});

describe('sourceLabel', () => {
  it('shortens links only', () => {
    expect(sourceLabel('https://www.pixiv.net/artworks/1/')).toBe('pixiv.net/artworks/1');
    expect(sourceLabel('Artbook/')).toBe('Artbook/');
  });
});

describe('isLink', () => {
  it('accepts only http and https', () => {
    expect(isLink('https://a.example')).toBe(true);
    expect(isLink('javascript:alert(1)')).toBe(false);
    expect(isLink('ftp://a.example')).toBe(false);
  });
});

describe('replaceSource', () => {
  it('replaces in place and skips what is there', () => {
    expect(replaceSource(['a', 'b', 'c'], 'b', ['x', 'c', 'y'])).toEqual(['a', 'x', 'y', 'c']);
  });
  it('adds at the end when the old one is gone', () => {
    expect(replaceSource(['a'], 'b', ['x', 'a'])).toEqual(['a', 'x']);
  });
});
