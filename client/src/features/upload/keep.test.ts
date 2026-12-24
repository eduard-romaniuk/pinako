import { describe, expect, it } from 'vitest';
import { isUnfinished, keptEntry, restoredEntry } from './keep';
import type { QueuedFile } from './store';

const entry = (changes: Partial<QueuedFile> = {}): QueuedFile => ({ id: 'u1', name: 'a.png', tags: ['x'], status: 'ready', progress: 0, similar: [], ...changes });
const file = new File(['1'], 'a.png', { type: 'image/png' });

describe('isUnfinished', () => {
  it('is what a closed page would lose', () => {
    for (const status of ['fetching', 'checking', 'ready', 'uploading', 'failed'] as const) expect(isUnfinished(entry({ status }))).toBe(true);
  });
  it('leaves out what is settled', () => {
    expect(isUnfinished(entry({ status: 'done' }))).toBe(false);
    expect(isUnfinished(entry({ status: 'duplicate' }))).toBe(false);
    expect(isUnfinished(entry({ status: 'failed', error: 'Not an image Pinako can store (PNG).' }))).toBe(false);
  });
});

describe('a share from another app', () => {
  it('is kept once it is saved', () => {
    expect(isUnfinished(entry({ share: '1' }))).toBe(false);
    expect(isUnfinished(entry({ share: '1', into: { folderId: null, commonTags: [] } }))).toBe(true);
  });
});

describe('restoredEntry', () => {
  const back = (it: QueuedFile, f?: File) => restoredEntry({ id: it.id, entry: keptEntry(it) }, f);

  it('comes back as failed with its file, tags and token', () => {
    const it = back(entry({ file, status: 'uploading', progress: 0.5, token: 't', preview: 'blob:x' }), file);
    expect(it).toMatchObject({ id: 'u1', status: 'failed', progress: 0, file, tags: ['x'], token: 't', error: 'Not uploaded: Pinako was closed.' });
    expect(it.preview).toBeUndefined();
  });
  it('keeps an earlier reason and the preview of a link', () => {
    const it = back(entry({ url: 'https://a.example', status: 'failed', error: 'Nope.', preview: 'data:image/png;base64,' }));
    expect(it).toMatchObject({ error: 'Nope.', preview: 'data:image/png;base64,', url: 'https://a.example' });
  });
  it('asks for the file again when it could not be kept', () => {
    expect(back(entry({ file })).error).toContain('Choose the file again');
  });
});
