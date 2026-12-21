import { describe, expect, it } from 'vitest';
import type { ItemTag, TagCategory } from '@/api/types';
import { layoutTags, tagTitle } from './tagGroups';

const tag = (name: string, usages: number, over: Partial<ItemTag> = {}): ItemTag => ({
  names: [name],
  type: 'general',
  category: null,
  usages,
  source: 'manual',
  confirmed: true,
  confidence: null,
  ...over,
});
const category = (name: string, order: number, isDefault = false): TagCategory => ({ version: 1, name, color: '', usages: 0, order, default: isDefault });

const categories = [category('default', 0, true), category('Pose', 2), category('Hair', 1), category('Empty', 3)];
const names = (tags: ItemTag[]) => tags.map((t) => t.names[0]);
const opts = { groupGeneral: true, review: true };

describe('layoutTags', () => {
  it('orders categories, puts Other and Meta last, and sorts by use', () => {
    const { groups } = layoutTags(
      [
        tag('highres', 900, { type: 'meta' }),
        tag('staff', 5, { category: 'default' }),
        tag('lost', 7, { category: 'gone' }),
        tag('sitting', 3, { category: 'Pose' }),
        tag('twintails', 10, { category: 'Hair' }),
        tag('long_hair', 80, { category: 'Hair' }),
        tag('bangs', 10, { category: 'Hair' }),
      ],
      categories,
      opts,
    );
    expect(groups.map((g) => [g.title, names(g.tags)])).toEqual([
      ['Hair', ['long_hair', 'bangs', 'twintails']],
      ['Pose', ['sitting']],
      ['Other', ['lost', 'staff']],
      ['Meta', ['highres']],
    ]);
  });

  it('gives artists, series and characters a row each', () => {
    const { rows, groups } = layoutTags([tag('frieren', 2, { type: 'character' }), tag('hiro', 1, { type: 'artist' })], categories, opts);
    expect(rows.map((r) => [r.type, names(r.tags)])).toEqual([
      ['artist', ['hiro']],
      ['character', ['frieren']],
    ]);
    expect(groups).toEqual([]);
  });

  it('sets tags of any type apart for review, out of the counts', () => {
    const { review, rows, groups } = layoutTags(
      [tag('blush', 4, { category: 'Hair', confirmed: false }), tag('bob', 2, { category: 'Hair' }), tag('himmel', 9, { type: 'character', confirmed: false })],
      categories,
      opts,
    );
    expect(names(review)).toEqual(['himmel', 'blush']);
    expect(rows).toEqual([]);
    expect(groups.map((g) => [g.title, g.tags.length])).toEqual([['Hair', 1]]);
  });

  it('leaves unconfirmed tags in place without a review box', () => {
    const { review, groups } = layoutTags([tag('blush', 4, { confirmed: false })], categories, { ...opts, review: false });
    expect(review).toEqual([]);
    expect(names(groups[0]!.tags)).toEqual(['blush']);
  });

  it('shows General as one group when not grouped, or when nothing has a category', () => {
    const tags = [tag('a', 1, { category: 'Hair' }), tag('b', 2)];
    expect(layoutTags(tags, categories, { ...opts, groupGeneral: false }).groups.map((g) => g.title)).toEqual(['General']);
    expect(layoutTags([tags[1]!], categories, opts).groups.map((g) => g.title)).toEqual(['General']);
  });
});

describe('tagTitle', () => {
  it('says how often a tag is used and how sure the auto-tagger was', () => {
    expect(tagTitle(tag('long_hair', 1204))).toBe('long hair\nOn 1,204 items');
    expect(tagTitle(tag('a', 1, { confidence: 0.456 }))).toBe('a\nOn 1 item\nAuto-tagged, 46% confidence');
  });
});
