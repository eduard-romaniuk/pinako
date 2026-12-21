import { describe, expect, it, vi } from 'vitest';
import type { MicroItem } from './api';
import { describe as words, send, type SendDeps, type Target } from './send';

const conn = { origin: 'http://pinako.test', user: 'eduard', token: 't', tokenVersion: 1 };
const item = (id: number, extra: Partial<MicroItem> = {}): MicroItem => ({
  id,
  name: null,
  thumbnailUrl: 'data/t.jpg',
  creationTime: '2026-12-03T10:00:00Z',
  folders: [],
  inbox: true,
  trashedTime: null,
  tagCount: 3,
  ...extra,
});

type Route = (body: unknown, init: RequestInit) => { status?: number; json: unknown } | 'offline';

function fakeFetch(routes: Record<string, Route>) {
  const calls: { path: string; body: unknown }[] = [];
  const fetcher = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const key = `${init.method} ${url.pathname.replace(/^\/api/, '')}`;
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    calls.push({ path: key, body });
    const route = routes[key];
    if (!route) throw new Error('no route ' + key);
    const r = route(body, init);
    if (r === 'offline') throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify(r.json), { status: r.status ?? 200 });
  });
  return { fetcher: fetcher as unknown as typeof fetch, calls };
}

function deps(fetcher: typeof fetch, over: Partial<SendDeps> = {}): SendDeps & { kept: unknown[] } {
  const kept: unknown[] = [];
  return {
    connection: async () => conn,
    hasAllSites: async () => true,
    fetchImage: async () => new Blob(['img'], { type: 'image/png' }),
    enqueue: async (t, b) => {
      kept.push([t, b]);
      return true;
    },
    fetcher,
    kept,
    ...over,
  };
}

const DONE = { job: null, done: true, found: 1, checked: 1 };

const page: Target = { page: 'https://site.test/post/1', image: 'https://cdn.site.test/1.png' };

describe('send', () => {
  it('saves through Pinako', async () => {
    const { fetcher, calls } = fakeFetch({ 'POST /items/from-browser': () => ({ json: { ...DONE, items: [item(5)], alreadySaved: [], sameFile: false } }) });
    const o = await send({ ...page, tags: ['snow'] }, deps(fetcher));
    expect(o).toMatchObject({ kind: 'saved', fromBrowser: false });
    expect(calls[0]!.body).toEqual({ page: page.page, image: page.image, tags: ['snow'] });
    expect(words(o).title).toBe('Saved to Inbox');
    expect(words(o).detail).toBe('with 3 tags');
  });

  it('files into the folder by id', async () => {
    const { fetcher, calls } = fakeFetch({
      'GET /folders': () => ({ json: { results: [{ id: 7, name: 'Winter', parent: null, kind: 'folder', position: 0 }] } }),
      'POST /items/from-browser': () => ({ json: { ...DONE, items: [item(5)], alreadySaved: [], sameFile: false } }),
    });
    const o = await send({ ...page, folderId: 7, folderName: 'Winter' }, deps(fetcher));
    expect(calls[1]!.body).toMatchObject({ folders: [7] });
    expect(words(o, 'Winter').title).toBe('Saved to Winter');
  });

  it('finds a folder typed while offline by name, else uses the Inbox', async () => {
    const { fetcher, calls } = fakeFetch({
      'GET /folders': () => ({ json: { results: [{ id: 7, name: 'Winter', parent: null, kind: 'folder', position: 0 }] } }),
      'POST /items/from-browser': () => ({ json: { ...DONE, items: [item(5)], alreadySaved: [], sameFile: false } }),
    });
    await send({ ...page, folderName: 'winter' }, deps(fetcher));
    expect(calls[1]!.body).toMatchObject({ folders: [7] });
    const o = await send({ ...page, folderName: 'Gone' }, deps(fetcher));
    expect(calls[3]!.body).not.toHaveProperty('folders');
    expect(words(o, 'Gone').title).toBe('Saved to Inbox');
  });

  it('sends the image from the browser when Pinako cannot fetch it', async () => {
    let n = 0;
    const { fetcher, calls } = fakeFetch({
      'POST /items/from-browser': (body) =>
        n++ === 0
          ? { status: 400, json: { name: 'SiteFetchError', description: 'HTTP 403', canSendFromBrowser: true } }
          : { json: { ...DONE, items: [item(6)], alreadySaved: [], sameFile: false }, ...(body ? {} : {}) },
      'POST /uploads': () => ({ json: { token: 'tok' } }),
    });
    const o = await send(page, deps(fetcher));
    expect(o).toMatchObject({ kind: 'saved', fromBrowser: true });
    expect(calls.map((c) => c.path)).toEqual(['POST /items/from-browser', 'POST /uploads', 'POST /items/from-browser']);
    expect(calls[2]!.body).toMatchObject({ contentToken: 'tok' });
  });

  it('asks for permission before the browser sends images', async () => {
    const { fetcher } = fakeFetch({
      'POST /items/from-browser': () => ({ status: 400, json: { name: 'SiteFetchError', description: 'x', canSendFromBrowser: true } }),
    });
    const o = await send(page, deps(fetcher, { hasAllSites: async () => false }));
    expect(o.kind).toBe('needs-permission');
  });

  it('reports what is already saved', async () => {
    const { fetcher } = fakeFetch({
      'POST /items/from-browser': () => ({ json: { ...DONE, items: [], alreadySaved: [item(3, { inbox: false, folders: [{ id: 1, name: 'Characters' }] })], sameFile: false } }),
    });
    const o = await send(page, deps(fetcher));
    expect(o).toMatchObject({ kind: 'already', sameFile: false });
    expect(words(o).title).toBe('Already in your library');
    expect(words(o).detail).toMatch(/in Characters$/);
  });

  it('keeps the send, with the image, when Pinako is away', async () => {
    const { fetcher } = fakeFetch({ 'POST /items/from-browser': () => 'offline' });
    const d = deps(fetcher);
    const o = await send(page, d);
    expect(o.kind).toBe('queued');
    expect(d.kept).toHaveLength(1);
    expect((d.kept[0] as [Target, Blob])[1]).toBeInstanceOf(Blob);
  });

  it('does not keep it again while delivering kept sends', async () => {
    const { fetcher } = fakeFetch({ 'POST /items/from-browser': () => 'offline' });
    await expect(send(page, deps(fetcher), { queue: false })).rejects.toThrow(/reached/);
  });

  it('tells a signed-out extension to sign in again', async () => {
    const { fetcher } = fakeFetch({ 'POST /items/from-browser': () => ({ status: 401, json: { name: 'NotSignedInError', description: 'x' } }) });
    expect((await send(page, deps(fetcher))).kind).toBe('signed-out');
  });

  it('needs a connection', async () => {
    const { fetcher } = fakeFetch({});
    expect((await send(page, deps(fetcher, { connection: async () => null }))).kind).toBe('not-connected');
  });

  it('follows a long save until it is done, with progress', async () => {
    let asked = 0;
    const { fetcher, calls } = fakeFetch({
      'POST /items/from-browser': () => ({ json: { job: 'j1', done: false, found: 0, checked: 0 } }),
      'GET /items/from-browser/j1': () =>
        ++asked < 3
          ? { json: { job: 'j1', done: false, found: 20, checked: asked } }
          : { json: { ...DONE, found: 21, items: [item(1), item(2)], alreadySaved: [], sameFile: false, failed: 1, next: 21 } },
    });
    const seen: string[] = [];
    const o = await send({ page: page.page }, deps(fetcher, { onProgress: (f, c) => seen.push(`${c}/${f}`) }));
    expect(seen).toEqual(['0/0', '1/20', '2/20']);
    expect(calls.filter((c) => c.path.startsWith('GET'))).toHaveLength(3);
    expect(o).toMatchObject({ kind: 'saved', failed: 1, next: 21 });
    expect(words(o).detail).toBe("1 couldn't be saved · the page has more images");
    expect(words(o).tone).toBe('warn');
  });

  it('goes on with the rest of a page', async () => {
    const { fetcher, calls } = fakeFetch({ 'POST /items/from-browser': () => ({ json: { ...DONE, items: [item(1)], alreadySaved: [] } }) });
    await send({ page: page.page, first: 21 }, deps(fetcher));
    expect(calls[0]!.body).toEqual({ page: page.page, first: 21 });
  });

  it('sends the link around a thumbnail', async () => {
    const { fetcher, calls } = fakeFetch({
      'POST /items/from-browser': () => ({ json: { ...DONE, items: [item(1)], alreadySaved: [], smallCopy: true } }),
    });
    const o = await send({ ...page, link: 'https://site.test/posts/9' }, deps(fetcher));
    expect(calls[0]!.body).toMatchObject({ link: 'https://site.test/posts/9' });
    expect(words(o).tone).toBe('warn');
    expect(words(o).detail).toMatch(/smaller copy/);
  });

  it('says so when Pinako restarted mid-save, and does not keep it', async () => {
    const { fetcher } = fakeFetch({
      'POST /items/from-browser': () => ({ json: { job: 'j1', done: false, found: 0, checked: 0 } }),
      'GET /items/from-browser/j1': () => ({ status: 404, json: { name: 'JobNotFoundError', description: 'x' } }),
    });
    const d = deps(fetcher);
    const o = await send({ page: page.page }, d);
    expect(o).toMatchObject({ kind: 'error' });
    expect(words(o).detail).toMatch(/restarted/);
    expect(d.kept).toHaveLength(0);
  });

  it('gives up when Pinako stops answering mid-save', async () => {
    const { fetcher } = fakeFetch({
      'POST /items/from-browser': () => ({ json: { job: 'j1', done: false, found: 0, checked: 0 } }),
      'GET /items/from-browser/j1': () => 'offline',
    });
    let now = 0;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const d = deps(fetcher, { sleep: async () => void (now += 20_000) });
    const o = await send({ page: page.page }, d);
    vi.restoreAllMocks();
    expect(words(o).detail).toMatch(/Lost contact/);
    expect(d.kept).toHaveLength(0);
  });

  it('reports a stopped save with where to go on', async () => {
    const { fetcher } = fakeFetch({
      'POST /items/from-browser': () => ({ json: { ...DONE, items: [item(1), item(2)], alreadySaved: [], stopped: true, next: 3 } }),
    });
    const o = await send({ page: page.page }, deps(fetcher));
    expect(o).toMatchObject({ kind: 'saved', stopped: true, next: 3 });
    expect(words(o).title).toBe('Stopped after saving 2 images');
    expect(words(o).tone).toBe('warn');
  });
});
