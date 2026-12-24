import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadShareFile, openShareSheet, PART_BYTES, shareParts, shareSource, TooLargeError, type ShareSource } from './shareOut';

const sized = (...sizes: number[]) => sizes.map((size) => ({ size }));
const counts = (parts: unknown[][]) => parts.map((p) => p.length);

describe('shareParts', () => {
  it('keeps to the most files the browser takes at once', () => {
    expect(counts(shareParts(sized(...Array<number>(10).fill(1))))).toEqual([10]);
    expect(counts(shareParts(sized(...Array<number>(20).fill(1))))).toEqual([10, 10]);
    expect(counts(shareParts(sized(...Array<number>(11).fill(1))))).toEqual([10, 1]);
  });
  it('keeps to the most bytes, in order', () => {
    expect(shareParts(sized(30, 20, 1, 50, 10), 10, 50)).toEqual([sized(30, 20), sized(1), sized(50), sized(10)]);
    expect(shareParts([])).toEqual([]);
  });
});

describe('shareSource', () => {
  const item = { id: 5, contentUrl: 'data/items/5.jpg', previewUrl: 'data/items/5.jpg', mimeType: 'image/jpeg', type: 'image' as const, downloadName: 'fox_5.jpg' };
  it('shares the original under its readable name', () => {
    expect(shareSource(item)).toEqual({ url: '/data/items/5.jpg', name: 'fox_5.jpg', type: 'image/jpeg', preview: false });
  });
  it('shares the image inside a drawing file, which Chrome refuses itself', () => {
    const psd = { ...item, mimeType: 'image/vnd.adobe.photoshop', contentUrl: 'data/items/5.psd', previewUrl: 'data/previews/5.png', downloadName: 'fox_5.psd' };
    expect(shareSource(psd)).toEqual({ url: '/data/previews/5.png', name: 'fox_5.png', type: 'image/png', preview: true });
    expect(shareSource({ ...psd, previewUrl: null })).toBeNull();
  });
  it('has nothing for an image type Chrome refuses', () => {
    expect(shareSource({ ...item, mimeType: 'image/heic' })).toBeNull();
  });
});

describe('loadShareFile', () => {
  afterEach(() => vi.unstubAllGlobals());
  const source: ShareSource = { url: '/data/items/5.jpg', name: 'fox_5.jpg', type: 'image/jpeg', preview: false };
  const load = (res: Response, progress: (n: number) => void = () => {}) => {
    vi.stubGlobal('fetch', async () => res);
    return loadShareFile(source, new AbortController().signal, progress);
  };
  it('gives the file its name and type, whatever the server says', async () => {
    const steps: number[] = [];
    const file = await load(new Response('12345', { headers: { 'Content-Length': '5', 'Content-Type': 'application/octet-stream' } }), (n) => steps.push(n));
    expect([file.name, file.type, file.size]).toEqual(['fox_5.jpg', 'image/jpeg', 5]);
    expect(steps.at(-1)).toBe(1);
  });
  it('stops at files over the limit and at errors', async () => {
    await expect(load(new Response('1', { headers: { 'Content-Length': String(PART_BYTES + 1) } }))).rejects.toBeInstanceOf(TooLargeError);
    await expect(load(new Response('no', { status: 404 }))).rejects.toThrow('404');
  });
});

describe('openShareSheet', () => {
  afterEach(() => vi.unstubAllGlobals());
  const result = (error?: DOMException) => {
    vi.stubGlobal('navigator', { share: async () => { if (error) throw error; } });
    return openShareSheet([]);
  };
  it('tells a closed share sheet from a failure and a late tap', async () => {
    expect(await result()).toBe('shared');
    expect(await result(new DOMException('Share canceled', 'AbortError'))).toBe('cancelled');
    expect(await result(new DOMException('Share failed', 'AbortError'))).toBe('failed');
    expect(await result(new DOMException('Permission denied', 'NotAllowedError'))).toBe('refused');
  });
});
