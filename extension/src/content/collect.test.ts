import { describe, expect, it } from 'vitest';
import { absolute, byResolution, isImageFile, isSmall, largestFromSrcset, mergeFound } from './collect';

const base = 'https://site.test/gallery/page.html';

describe('largestFromSrcset', () => {
  it('takes the widest w candidate', () => {
    expect(largestFromSrcset('a.jpg 320w, /img/b.jpg 1280w, c.jpg 640w', base)).toBe('https://site.test/img/b.jpg');
  });

  it('takes the highest density', () => {
    expect(largestFromSrcset('a.jpg, b.jpg 2x, c.jpg 1.5x', base)).toBe('https://site.test/gallery/b.jpg');
  });

  it('keeps commas inside addresses', () => {
    expect(largestFromSrcset('https://cdn.test/w_200,h_100/a.jpg 200w, https://cdn.test/w_900,h_450/a.jpg 900w', base)).toBe(
      'https://cdn.test/w_900,h_450/a.jpg',
    );
  });
});

it('absolute keeps web and raster data addresses only', () => {
  expect(absolute('../x.png', base)).toBe('https://site.test/x.png');
  expect(absolute('data:image/png;base64,AAAA', base)).toMatch(/^data:image\/png/);
  expect(absolute('data:image/svg+xml,<svg/>', base)).toBeNull();
  expect(absolute('javascript:alert(1)', base)).toBeNull();
});

it('isImageFile skips svg and pages', () => {
  expect(isImageFile('https://a.test/b.png')).toBe(true);
  expect(isImageFile('https://a.test/b.svg')).toBe(false);
  expect(isImageFile('https://a.test/post/123')).toBe(false);
});

it('mergeFound keeps one entry per address with the biggest size', () => {
  expect(
    mergeFound([
      { url: 'a', width: 0, height: 0 },
      { url: 'b', width: 10, height: 10 },
      { url: 'a', width: 800, height: 600 },
    ]),
  ).toEqual([
    { url: 'a', width: 800, height: 600 },
    { url: 'b', width: 10, height: 10 },
  ]);
});

it('isSmall means small on both sides, and unknown sizes are not small', () => {
  expect(isSmall({ url: 'a', width: 150, height: 120 })).toBe(true);
  expect(isSmall({ url: 'a', width: 150, height: 900 })).toBe(false);
  expect(isSmall({ url: 'a', width: 0, height: 0 })).toBe(false);
});

it('byResolution puts the biggest first, equal ones in page order and unknown sizes last', () => {
  const list = [
    { url: 'unknown', width: 0, height: 0 },
    { url: 'preview', width: 1200, height: 652 },
    { url: 'avatar', width: 250, height: 250 },
    { url: 'page-1', width: 4093, height: 2223 },
    { url: 'page-2', width: 4093, height: 2223 },
  ];
  expect(byResolution(list).map((f) => f.url)).toEqual(['page-1', 'page-2', 'preview', 'avatar', 'unknown']);
});

describe('mergeFound links', () => {
  it('keeps the first link around an image', () => {
    const merged = mergeFound([
      { url: 'https://cdn.test/a.jpg', width: 0, height: 0 },
      { url: 'https://cdn.test/a.jpg', link: 'https://site.test/posts/1', width: 300, height: 200 },
      { url: 'https://cdn.test/a.jpg', link: 'https://site.test/posts/2', width: 0, height: 0 },
    ]);
    expect(merged).toEqual([{ url: 'https://cdn.test/a.jpg', link: 'https://site.test/posts/1', width: 300, height: 200 }]);
  });
});
