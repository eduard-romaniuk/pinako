import { afterEach, describe, expect, it, vi } from 'vitest';
import { absoluteUrl, canCopy, copyImage, downloadUrlData, extOf, fileName, itemLink, SEARCH_SITES, searchHref } from './share';

describe('share', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('builds the DownloadURL string', () => {
    expect(downloadUrlData('image/png', 'rem_12.png', 'http://localhost:8080/data/items/12.png')).toBe(
      'image/png:rem_12.png:http://localhost:8080/data/items/12.png',
    );
  });

  it('keeps colons out of the name part', () => {
    expect(downloadUrlData('image/jpeg', 'a:b.jpg', 'http://x/1.jpg')).toBe('image/jpeg:a_b.jpg:http://x/1.jpg');
  });

  it('names files by download name or id', () => {
    expect(fileName({ id: 5, contentUrl: '', mimeType: 'image/jpeg', type: 'image', downloadName: 'x_5.jpg' })).toBe('x_5.jpg');
    expect(fileName({ id: 5, contentUrl: '', mimeType: 'image/jpeg', type: 'image' })).toBe('pinako_5.jpg');
  });

  it('makes media and item URLs absolute', () => {
    expect(absoluteUrl('data/items/1.png', 'http://host:9/item/1?q=a')).toBe('http://host:9/data/items/1.png');
    expect(itemLink(7, 'http://host:9/folder/3')).toBe('http://host:9/item/7');
  });

  it('names the extension of a drawing program file', () => {
    expect(extOf('image/vnd.adobe.photoshop')).toBe('psd');
    expect(extOf('application/x-clip-studio-paint')).toBe('clip');
    expect(extOf('image/jpeg')).toBe('jpg');
    expect(fileName({ id: 5, contentUrl: '', mimeType: 'application/x-krita', type: 'image' })).toBe('pinako_5.kra');
  });

  it('hands search sites the whole link to the image', () => {
    expect(searchHref(SEARCH_SITES[2], 'data/items/1.png?expires=5&signature=ab', 'https://host/item/1')).toBe(
      'https://tineye.com/search?url=https%3A%2F%2Fhost%2Fdata%2Fitems%2F1.png%3Fexpires%3D5%26signature%3Dab',
    );
  });

  it('cannot copy an item with no image', async () => {
    expect(canCopy({ previewUrl: null })).toBe(false);
    await expect(copyImage({ id: 1, contentUrl: 'data/items/1.psd', previewUrl: null, mimeType: 'image/vnd.adobe.photoshop', type: 'image' })).rejects.toThrow(
      /no image to copy|https or localhost/,
    );
  });
});
