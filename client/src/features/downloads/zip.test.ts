import { describe, expect, it } from 'vitest';
import type { Folder } from '@/api/types';
import { folderZipSource } from './zip';

const folder = (over: Partial<Folder>): Folder => ({
  version: 1,
  id: 4,
  parent: null,
  kind: 'folder',
  name: 'Comic',
  description: null,
  position: 0,
  query: null,
  sort: null,
  icon: null,
  color: null,
  itemCount: 3,
  treeItemCount: 3,
  coverItem: null,
  autoTags: [],
  inheritedAutoTags: [],
  creationTime: '2026-12-01T00:00:00Z',
  lastEditTime: null,
  ...over,
});

describe('folderZipSource', () => {
  it("keeps a plain folder's sort", () => {
    expect(folderZipSource(folder({ sort: 'file-size' }))).toEqual({ query: 'folder:4 sort:file-size', name: 'Comic' });
    expect(folderZipSource(folder({}))).toEqual({ query: 'folder:4', name: 'Comic' });
    expect(folderZipSource(folder({}), true)).toEqual({ query: 'folder-tree:4', name: 'Comic' });
  });
  it("uses a smart folder's saved query", () => {
    expect(folderZipSource(folder({ kind: 'smart', query: 'artist:hiro sort:file-size', name: 'Best' }))).toEqual({ query: 'artist:hiro sort:file-size', name: 'Best' });
  });
});
