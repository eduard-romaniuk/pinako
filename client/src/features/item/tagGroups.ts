import type { ItemTag, TagCategory, TagType } from '@/api/types';
import { tagLabel } from '@/features/tags/tagMeta';

/** Types that get one short row; the other tags go in collapsible groups. */
export const ROW_TYPES: TagType[] = ['artist', 'series', 'character'];

export interface TagGroup {
  /** What remembers that the group is collapsed. */
  key: string;
  title: string;
  tags: ItemTag[];
}

export interface TagLayout {
  rows: { type: TagType; tags: ItemTag[] }[];
  /** Tags waiting for review, of any type. They are left out of the rows and groups. */
  review: ItemTag[];
  groups: TagGroup[];
}

/** Most used first, then by name. */
export const byUsage = (a: ItemTag, b: ItemTag) => b.usages - a.usages || a.names[0]!.localeCompare(b.names[0]!);

/** General categories in their order, without the default one (shown as "Other"). */
export const namedCategories = (categories: TagCategory[]) =>
  categories.filter((c) => !c.default).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

function groupGeneral(tags: ItemTag[], categories: TagCategory[]): TagGroup[] {
  const named = namedCategories(categories)
    .map((c) => ({ key: `category:${c.name}`, title: c.name, tags: tags.filter((t) => t.category === c.name) }))
    .filter((g) => g.tags.length);
  const known = new Set(named.map((g) => g.title));
  const other = tags.filter((t) => !known.has(t.category ?? ''));
  if (other.length) named.push(named.length ? { key: 'other', title: 'Other', tags: other } : { key: 'general', title: 'General', tags: other });
  return named;
}

/**
 * Where each tag of an item goes: artists, series and characters in rows,
 * then the General categories, then Meta. With `review`, unconfirmed tags
 * are set apart.
 */
export function layoutTags(tags: ItemTag[], categories: TagCategory[], opts: { groupGeneral: boolean; review: boolean }): TagLayout {
  const sorted = [...tags].sort(byUsage);
  const review = opts.review ? sorted.filter((t) => !t.confirmed) : [];
  const rest = opts.review ? sorted.filter((t) => t.confirmed) : sorted;
  const of = (type: TagType) => rest.filter((t) => t.type === type);
  const general = of('general');
  const meta = of('meta');
  const groups = opts.groupGeneral ? groupGeneral(general, categories) : general.length ? [{ key: 'general', title: 'General', tags: general }] : [];
  if (meta.length) groups.push({ key: 'meta', title: 'Meta', tags: meta });
  return {
    rows: ROW_TYPES.map((type) => ({ type, tags: of(type) })).filter((r) => r.tags.length),
    review,
    groups,
  };
}

/** A tag's tooltip: its full name, how many items have it, and how sure the auto-tagger was. */
export function tagTitle(tag: ItemTag): string {
  const used = `On ${tag.usages.toLocaleString('en-US')} item${tag.usages === 1 ? '' : 's'}`;
  const sure = tag.confidence != null ? `\nAuto-tagged, ${Math.round(tag.confidence * 100)}% confidence` : '';
  return `${tagLabel(tag.names[0]!)}\n${used}${sure}`;
}
