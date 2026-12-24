import { useInfiniteQuery } from '@tanstack/react-query';
import { Palette, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { get } from '@/api/client';
import type { MicroItem, Paged, Tag } from '@/api/types';
import { EmptyState, ErrorBox, Select, Spinner, TextField } from '@/components/ui';
import { Page, PageHeader, PageMeta } from '@/components/ui/PageHeader';
import { useInfiniteTagSuggestions } from '@/features/tags/suggest';
import { TagMatchName } from '@/features/tags/TagMatchName';
import { artistHref } from '@/features/tags/tagHref';
import { tagLabel } from '@/features/tags/tagMeta';
import { StackCard } from '@/components/ui/StackCard';
import s from './Artists.module.css';

type ListTag = Pick<Tag, 'names' | 'usages'> & { matchedName?: string; coverItems: MicroItem[] };

/** The covers come with each artist, so the page loads in one request. */
const FIELDS = 'names,usages,coverItems';

const SORTS = [
  { value: 'usages', label: 'Item count' },
  { value: 'name', label: 'Name' },
  { value: 'creation-date', label: 'Recently added' },
];

export function ArtistsPage() {
  const [needle, setNeedle] = useState('');
  const [debounced, setDebounced] = useState('');
  const [sort, setSort] = useState('usages');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(needle), 200);
    return () => clearTimeout(t);
  }, [needle]);
  const n = debounced.trim();
  const query = `type:artist sort:${sort}`;
  const browse = useInfiniteQuery({
    queryKey: ['tags', query, FIELDS],
    enabled: !n,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => get<Paged<ListTag>>('/tags/', { query: { query, offset: pageParam, limit: 60, fields: FIELDS } }),
    getNextPageParam: (last) => (last.offset + last.results.length < last.total ? last.offset + last.results.length : undefined),
  });
  const found = useInfiniteTagSuggestions<ListTag>(n, { type: 'artist', pageSize: 60, fields: FIELDS, enabled: !!n });
  const list = n ? found : browse;
  const artists: ListTag[] = (n ? found.data?.pages.flatMap((p) => p.results) : browse.data?.pages.flatMap((p) => p.results)) ?? [];
  const total = list.data?.pages[0]?.total;

  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => {
      if (e[0]?.isIntersecting && list.hasNextPage && !list.isFetchingNextPage) list.fetchNextPage();
    }, { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [list]);

  return (
    <Page>
      <PageHeader
        title="Artists"
        meta={total !== undefined && <PageMeta>{total === 1 ? '1 artist' : `${total.toLocaleString('en-US')} artists`}</PageMeta>}
        actions={
          <>
            <TextField label="Find an artist" icon={<Search size={14} aria-hidden />} placeholder="Find an artist" value={needle} onChange={(e) => setNeedle(e.target.value)} className={s.find} fieldClassName={s.findField} />
            <label className={s.sort}>
              Sort
              <Select value={sort} onChange={(e) => setSort(e.target.value)} disabled={!!n} title={n ? 'Best matches come first while finding an artist' : undefined}>
                {SORTS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </label>
          </>
        }
      />
      {list.isPending ? (
        <Spinner />
      ) : list.isError ? (
        <ErrorBox error={list.error} />
      ) : artists.length === 0 ? (
        n ? (
          <EmptyState title="No artists match" />
        ) : (
          <EmptyState title="No artists yet" />
        )
      ) : (
        <div className={s.cards}>
          {artists.map((a) => (
            <ArtistCard key={a.names[0]} artist={a} q={n} />
          ))}
        </div>
      )}
      <div ref={sentinel} />
    </Page>
  );
}

function ArtistCard({ artist, q }: { artist: ListTag; q: string }) {
  const name = artist.names[0]!;
  return (
    <StackCard
      to={artistHref(name)}
      images={artist.coverItems.flatMap((p) => (p.thumbnailUrl ? [{ url: p.thumbnailUrl, color: p.dominantColor }] : []))}
      placeholder={<Palette size={30} strokeWidth={1.6} aria-hidden />}
      name={q ? <TagMatchName names={artist.names} matchedName={artist.matchedName} q={q} spaced /> : tagLabel(name)}
      nameColor="var(--tag-artist)"
      detail={`${artist.usages.toLocaleString('en-US')} ${artist.usages === 1 ? 'item' : 'items'}`}
    />
  );
}
