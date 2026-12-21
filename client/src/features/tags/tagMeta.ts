import type { TagType } from '@/api/types';

export const TYPE_LABEL: Record<TagType, string> = {
  artist: 'Artist',
  series: 'Series',
  character: 'Characters',
  general: 'General',
  meta: 'Meta',
};

export const TYPE_SINGULAR: Record<TagType, string> = {
  artist: 'Artist',
  series: 'Series',
  character: 'Character',
  general: 'General',
  meta: 'Meta',
};

export const TYPE_COLOR: Record<TagType, string> = {
  artist: 'var(--tag-artist)',
  series: 'var(--tag-series)',
  character: 'var(--tag-character)',
  general: 'var(--tag-general)',
  meta: 'var(--tag-meta)',
};

/** Typing "artist:name" creates an Artist tag on the server; these are the prefixes. */
export const TYPE_PREFIXES: Record<string, TagType> = {
  artist: 'artist',
  series: 'series',
  character: 'character',
  char: 'character',
  general: 'general',
  meta: 'meta',
};

/** How a tag name is shown in lists: underscores read as spaces. Display only, never for links or queries. */
export const tagLabel = (name: string) => name.replace(/_/g, ' ');
