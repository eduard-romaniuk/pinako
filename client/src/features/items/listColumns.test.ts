import { describe, expect, it } from 'vitest';
import { COLUMNS, extensionOf, formatAdded, headerDir, headerSort, nameParts, toggleColumn, visibleColumns } from './listColumns';

const col = (id: string) => COLUMNS.find((c) => c.id === id)!;

describe('visibleColumns', () => {
  it('keeps table order and always shows Name', () => {
    expect(visibleColumns(['size', 'tags'], 2000).map((c) => c.id)).toEqual(['name', 'tags', 'size']);
    expect(visibleColumns([], 2000).map((c) => c.id)).toEqual(['name']);
  });

  it('drops columns from the right when they do not fit', () => {
    const all = COLUMNS.map((c) => c.id);
    expect(visibleColumns(all, 600).map((c) => c.id)).toEqual(['name', 'tags', 'dimensions']);
    expect(visibleColumns(all, 100).map((c) => c.id)).toEqual(['name']);
  });
});

describe('toggleColumn', () => {
  it('shows and hides columns, never Name', () => {
    expect(toggleColumn(['name', 'size'], 'size')).toEqual(['name']);
    expect(toggleColumn(['name', 'size'], 'tags')).toEqual(['name', 'tags', 'size']);
    expect(toggleColumn(['name'], 'name')).toEqual(['name']);
  });
});

describe('header sorting', () => {
  it('sorts a new column in its natural direction', () => {
    expect(headerSort('', col('name'))).toBe('sort:name');
    expect(headerSort('', col('size'))).toBe('sort:file-size');
    expect(headerSort('sort:area', col('added'))).toBe('');
  });

  it('flips the sorted column', () => {
    expect(headerSort('sort:name', col('name'))).toBe('sort:name,desc');
    expect(headerSort('sort:name,desc', col('name'))).toBe('sort:name');
    expect(headerSort('', col('added'))).toBe('sort:date,asc');
    expect(headerSort('sort:file-size', col('size'))).toBe('sort:file-size,asc');
  });

  it('has no sort for tags and folders', () => {
    expect(headerSort('', col('tags'))).toBeNull();
    expect(headerDir('', col('folders'))).toBeNull();
  });

  it('shows the arrow on the sorted column only', () => {
    expect(headerDir('', col('added'))).toBe('desc');
    expect(headerDir('sort:name', col('name'))).toBe('asc');
    expect(headerDir('sort:name', col('added'))).toBeNull();
    expect(headerDir('sort:random', col('added'))).toBeNull();
  });
});

describe('cells', () => {
  it('names extensions', () => {
    expect(extensionOf('image/jpeg')).toBe('JPG');
    expect(extensionOf('image/png')).toBe('PNG');
    expect(extensionOf('image/vnd.adobe.photoshop')).toBe('PSD');
    expect(extensionOf('application/x-krita')).toBe('KRA');
  });

  it('uses the name, else the download name', () => {
    expect(nameParts({ id: 1, name: 'sky', mimeType: 'image/png', downloadName: 'x_1.png' })).toEqual({ base: 'sky', ext: 'png' });
    expect(nameParts({ id: 1, name: null, mimeType: 'image/jpeg', downloadName: 'hiro_sato_1.jpg' })).toEqual({ base: 'hiro_sato_1', ext: 'jpg' });
    expect(nameParts({ id: 7, name: null, mimeType: 'image/gif' })).toEqual({ base: '7', ext: 'gif' });
  });

  it('formats the date added', () => {
    const now = new Date(2026, 11, 14, 10, 0);
    expect(formatAdded(new Date(2026, 11, 14, 9, 12).toISOString(), now)).toMatch(/^Today, /);
    expect(formatAdded(new Date(2026, 11, 13, 22, 5).toISOString(), now)).toMatch(/^Yesterday, /);
    expect(formatAdded(new Date(2026, 11, 10, 8, 0).toISOString(), now)).toMatch(/2026/);
  });
});
