import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, Pencil } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { get } from '@/api/client';
import { useCan } from '@/api/queries';
import type { Paged, Item } from '@/api/types';
import { buttonClass, cx, ErrorBox } from '@/components/ui';
import { NestedPages, PageHeader } from '@/components/ui/PageHeader';
import { ItemListPage } from '@/features/items/ItemListPage';
import { tagToken } from '@/features/search/query';
import { useTag } from '@/features/tags/api';
import { tagLabel, TYPE_COLOR } from '@/features/tags/tagMeta';
import { ArtistLinks } from './ArtistLinks';
import s from './Artists.module.css';

type Sample = Pick<Item, 'id' | 'tags'>;

/** Most common tags of a type among the artist's items. */
function topTags(items: Sample[], type: 'series' | 'character', n = 6) {
  const counts = new Map<string, number>();
  for (const p of items) for (const t of p.tags) if (t.type === type) counts.set(t.names[0]!, (counts.get(t.names[0]!) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

export function ArtistPage() {
  const name = decodeURIComponent(useParams().name ?? '');
  const tag = useTag(name);
  const token = tagToken(tag.data?.names[0] ?? name);
  const can = useCan();
  const sample = useQuery({
    queryKey: ['artistSample', name],
    queryFn: () => get<Paged<Sample>>('/items/', { query: { query: token, limit: 100, fields: 'id,tags' } }).then((r) => r.results),
    staleTime: 60_000,
  });

  const t = tag.data;
  const about = (t?.description ?? '').trim();
  const series = topTags(sample.data ?? [], 'series');
  const characters = topTags(sample.data ?? [], 'character');

  const hasSide = series.length > 0 || characters.length > 0;
  const hero = (
    <section className={s.artist} aria-label="Artist">
      <NestedPages>
        <PageHeader
          above={
            <Link to="/artists" className={s.back}>
              <ChevronLeft size={15} aria-hidden /> Artists
            </Link>
          }
          title={tagLabel(t?.names[0] ?? name)}
          titleStyle={{ color: 'var(--tag-artist)' }}
          actions={
            t &&
            can('tags:edit:names') && (
              <Link to={`/tags?${new URLSearchParams({ tag: t.names[0]! })}`} className={buttonClass('secondary', 'sm')}>
                <Pencil size={13} aria-hidden /> Edit artist
              </Link>
            )
          }
        />
      </NestedPages>
      {tag.isError ? (
        <ErrorBox error={tag.error} />
      ) : (
        <div className={cx(s.artistBody, hasSide && s.artistBodySide)}>
          <div>
            {t && t.names.length > 1 && <div className={s.aka}>Also known as {t.names.slice(1).map(tagLabel).join(', ')}</div>}
            {about && <p className={s.about}>{about}</p>}
            {t && <ArtistLinks tag={t} canEdit={can('tags:edit:links')} />}
          </div>
          {hasSide && (
            <div className={s.side}>
              {series.length > 0 && <TagChips title="Series they appear with" tags={series} color={TYPE_COLOR.series} />}
              {characters.length > 0 && <TagChips title="Characters" tags={characters} color={TYPE_COLOR.character} />}
            </div>
          )}
        </div>
      )}
    </section>
  );

  return <ItemListPage key={name} title="Items" backLabel={tagLabel(t?.names[0] ?? name)} baseQuery={token} hero={hero} emptyText="No items by this artist match." />;
}

function TagChips({ title, tags, color }: { title: string; tags: [string, number][]; color: string }) {
  return (
    <div>
      <span className="section-label">{title}</span>
      <div className={s.chips}>
        {tags.map(([n, c]) => (
          <Link key={n} to={`/?${new URLSearchParams({ q: tagToken(n) })}`} className={s.chip} style={{ color }}>
            {tagLabel(n)} <span>{c}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
