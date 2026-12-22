import { describe, expect, it } from 'vitest';
import { isImageLink, normalizeAddress, shortUrl } from './url';

describe('normalizeAddress', () => {
  it('assumes http and keeps only the origin', () => {
    expect(normalizeAddress('pinako.example.com')).toBe('http://pinako.example.com');
    expect(normalizeAddress(' 192.168.1.5:8080/inbox/ ')).toBe('http://192.168.1.5:8080');
    expect(normalizeAddress('https://pinako.example.com/')).toBe('https://pinako.example.com');
    expect(normalizeAddress('http://localhost:8080')).toBe('http://localhost:8080');
  });

  it('refuses what is not a web address', () => {
    expect(() => normalizeAddress('')).toThrow(/address/);
    expect(() => normalizeAddress('ftp://x')).toThrow(/http/);
    expect(() => normalizeAddress('http://')).toThrow();
  });
});

describe('isImageLink', () => {
  it('spots links to image files', () => {
    expect(isImageLink('https://x.com/a/b.JPG?size=large')).toBe(true);
    expect(isImageLink('https://x.com/a/b.webp')).toBe(true);
    expect(isImageLink('https://x.com/a/b.html')).toBe(false);
    expect(isImageLink('https://x.com/photo.jpg/view')).toBe(false);
  });
});

it('shortUrl drops the scheme and www', () => {
  expect(shortUrl('https://www.pixiv.net/artworks/1?x=2')).toBe('pixiv.net/artworks/1?x=2');
  expect(shortUrl('https://example.com/')).toBe('example.com');
});

import { sameOrigin } from './url';

describe('sameOrigin', () => {
  it('tells Pinako\'s own pages', () => {
    expect(sameOrigin('http://localhost:8080/inbox', 'http://localhost:8080')).toBe(true);
    expect(sameOrigin('http://localhost:8081/inbox', 'http://localhost:8080')).toBe(false);
    expect(sameOrigin('chrome://extensions', 'http://localhost:8080')).toBe(false);
  });
});
