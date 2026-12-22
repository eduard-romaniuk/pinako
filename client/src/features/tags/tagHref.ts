import type { TagType } from '@/api/types';
import { tagToken } from '@/features/search/query';

export const artistHref = (name: string) => `/artist/${encodeURIComponent(name)}`;

/** Where clicking a tag goes: the artist's page, or the library filtered by any other tag. */
export const tagHref = (name: string, type: TagType) => (type === 'artist' ? artistHref(name) : `/?${new URLSearchParams({ q: tagToken(name) })}`);
