import { describe, expect, it } from 'vitest';
import { addItemsQuery, commitField, readField } from './addQuery';

describe('Add items search', () => {
  it('reads bare words as text and syntax as filters', () => {
    expect(readField('dragon -cat artist:frieren sort:name')).toEqual({ tokens: ['-cat', 'artist:frieren', 'sort:name'], words: ['dragon'] });
    expect(readField('clothing:scarf', ['Clothing']).tokens).toEqual(['scarf']);
  });

  it('builds the query from folder, chips and field', () => {
    expect(addItemsQuery(null, [], '')).toBe('');
    expect(addItemsQuery(4, ['frieren'], 'red dragon ext:png')).toBe('folder:4 frieren ext:png text:red text:dragon');
    expect(addItemsQuery(null, ['ext:jpg'], 'ext:png')).toBe('ext:png');
  });

  it('turns typed syntax into chips on Enter and keeps the text', () => {
    expect(commitField(['frieren'], 'red -cat ext:png dragon')).toEqual({ chips: ['frieren', '-cat', 'ext:png'], text: 'red dragon' });
    expect(commitField(['frieren'], 'frieren').chips).toEqual(['frieren']);
  });
});
