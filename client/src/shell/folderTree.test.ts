import { describe, expect, it } from 'vitest';
import type { Folder } from '@/api/types';
import { buildTree, folderPath, placeFolder, subtreeIds, visibleNodes } from './folderTree';

const f = (id: number, parent: number | null, position: number, name = `f${id}`) =>
  ({ id, parent, position, name, kind: 'folder' }) as Folder;

describe('folder tree', () => {
  const folders = [f(3, 1, 1), f(1, null, 0), f(2, 1, 0), f(4, null, 1), f(5, 99, 0)];
  it('nests by parent and sorts by position', () => {
    const tree = buildTree(folders);
    expect(tree.map((n) => n.folder.id)).toEqual([1, 4, 5]);
    expect(tree[0]!.children.map((n) => n.folder.id)).toEqual([2, 3]);
    expect(tree[0]!.children[0]!.depth).toBe(1);
  });
  it('hides children of collapsed folders', () => {
    const tree = buildTree(folders);
    expect(visibleNodes(tree, new Set()).map((n) => n.folder.id)).toEqual([1, 2, 3, 4, 5]);
    expect(visibleNodes(tree, new Set([1])).map((n) => n.folder.id)).toEqual([1, 4, 5]);
  });
  it('collects a folder and everything below it', () => {
    const more = [...folders, f(6, 3, 0)];
    expect([...subtreeIds(more, 1)].sort()).toEqual([1, 2, 3, 6]);
    expect([...subtreeIds(more, 4)]).toEqual([4]);
  });
  it('places a folder among new siblings and renumbers them', () => {
    const brief = (xs: ReturnType<typeof placeFolder>) => xs.map((x) => [x.folder.id, x.parent, x.position]);
    // 4 moves into 1, last: 2 and 3 keep 0 and 1.
    expect(brief(placeFolder(folders, 4, 1))).toEqual([[4, 1, 2]]);
    // 4 moves into 1, first: 2 and 3 shift down.
    expect(brief(placeFolder(folders, 4, 1, 0))).toEqual([
      [4, 1, 0],
      [2, undefined, 1],
      [3, undefined, 2],
    ]);
    // 3 moves before 2 within the same parent.
    expect(brief(placeFolder(folders, 3, 1, 0))).toEqual([
      [3, undefined, 0],
      [2, undefined, 1],
    ]);
  });
});

describe('folderPath', () => {
  it('lists ancestors top level first', () => {
    const all = [f(1, null, 0, 'Art'), f(2, 1, 0, 'Characters'), f(3, 2, 0, 'Frieren')];
    const byId = new Map(all.map((x) => [x.id, x]));
    expect(folderPath(all[2]!, byId)).toEqual(['Art', 'Characters']);
    expect(folderPath(all[0]!, byId)).toEqual([]);
  });
  it('orders smart folders together with folders among their siblings', () => {
    const smart = { ...f(7, 1, 1, 'Cats'), kind: 'smart' } as Folder;
    const mixed = [f(1, null, 0), f(2, 1, 0), smart, f(3, 1, 2)];
    const brief = (xs: ReturnType<typeof placeFolder>) => xs.map((x) => [x.folder.id, x.parent, x.position]);
    expect(brief(placeFolder(mixed, 3, 1, 0))).toEqual([
      [3, undefined, 0],
      [2, undefined, 1],
      [7, undefined, 2],
    ]);
  });
});
