import { describe, expect, it } from 'vitest';
import { isAccepted, linksIn, urlLabel } from './store';

describe('linksIn', () => {
  it('finds links in pasted text', () => {
    expect(linksIn('https://danbooru.donmai.us/posts/1\nhttps://gelbooru.com/index.php?page=post&s=view&id=2')).toEqual([
      'https://danbooru.donmai.us/posts/1',
      'https://gelbooru.com/index.php?page=post&s=view&id=2',
    ]);
  });
  it('drops duplicates and non-links', () => {
    expect(linksIn('see http://a.example/x http://a.example/x and ftp://b')).toEqual(['http://a.example/x']);
    expect(linksIn('no links here')).toEqual([]);
  });
  it('leaves out the sentence around a link', () => {
    expect(linksIn('Seen on https://a.example/x. (more: https://b.example/y), or 「https://c.example/z」')).toEqual(['https://a.example/x', 'https://b.example/y', 'https://c.example/z']);
    expect(linksIn('https://en.wikipedia.org/wiki/Bow_(ship)')).toEqual(['https://en.wikipedia.org/wiki/Bow_(ship)']);
  });
});

describe('urlLabel', () => {
  it('drops the scheme, www and a trailing slash', () => {
    expect(urlLabel('https://www.pixiv.net/artworks/1/')).toBe('pixiv.net/artworks/1');
  });
});

describe('isAccepted', () => {
  it('takes images by type and drawing program files by name', () => {
    expect(isAccepted(new File([''], 'a.png', { type: 'image/png' }))).toBe(true);
    expect(isAccepted(new File([''], 'Drawing.psd', { type: '' }))).toBe(true);
    expect(isAccepted(new File([''], 'sketch.clip', { type: 'application/octet-stream' }))).toBe(true);
    expect(isAccepted(new File([''], 'notes.txt', { type: 'text/plain' }))).toBe(false);
  });
});
