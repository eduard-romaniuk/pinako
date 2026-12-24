import { useInfiniteQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { get } from '@/api/client';
import { useCan } from '@/api/queries';
import type { Paged, Tag, TagType } from '@/api/types';
import { TAG_TYPES } from '@/api/types';
import { Button, cx, EmptyState, ErrorBox, Highlight, Segmented, Select, Spinner, TextField } from '@/components/ui';
import { Page, PageHeader } from '@/components/ui/PageHeader';
import { useTagCategories } from '@/features/search/FiltersPanel';
import { useIsPhone } from '@/lib/device';
import { useTagTypeCounts } from './api';
import { CategoriesView } from './CategoriesView';
import { TagDetail } from './TagDetail';
import { matchPositions, useInfiniteTagSuggestions } from './suggest';
import { TYPE_COLOR, TYPE_SINGULAR } from './tagMeta';
import s from './TagsPage.module.css';

type ListTag = Pick<Tag, 'names' | 'type' | 'category' | 'usages' | 'implications'>;
const LIST_FIELDS = 'names,type,category,usages,implications';

/** Implied tags named in a row; the rest are counted. */
const MAX_IMPLIED = 3;

const SORTS = [
  { value: 'usages', label: 'Item count' },
  { value: 'name', label: 'Name' },
  { value: 'edit-date', label: 'Recently edited' },
  { value: 'creation-date', label: 'Created' },
];

const short = (n: number | undefined) => (n === undefined ? '' : n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n));

/** Escape a typed needle for a wildcard name search. */
const needleQuery = (q: string) => {
  const t = q.trim().replace(/\s+/g, '_').replace(/([:\\,-])/g, '\\$1');
  return t ? `*${t}*` : '';
};

export function TagsPage() {
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'categories' ? 'categories' : 'tags';
  const can = useCan();
  const phone = useIsPhone();
  const [needle, setNeedle] = useState('');
  const [debounced, setDebounced] = useState('');
  const [type, setType] = useState<TagType | 'all'>('all');
  const [sort, setSort] = useState('usages');
  const selected = params.get('tag');
  const [creating, setCreating] = useState(false);
  const counts = useTagTypeCounts();
  const categories = useTagCategories().data ?? [];

  useEffect(() => {
    const t = setTimeout(() => setDebounced(needle), 200);
    return () => clearTimeout(t);
  }, [needle]);

  // Plain text gets fuzzy, ranked matches; text with * keeps the exact wildcard search.
  const fuzzy = debounced.trim() !== '' && !debounced.includes('*');
  const query = [fuzzy ? '' : needleQuery(debounced), type === 'all' ? '' : `type:${type}`, `sort:${sort}`].filter(Boolean).join(' ');
  const browse = useInfiniteQuery({
    queryKey: ['tags', query, LIST_FIELDS],
    enabled: !fuzzy,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      get<Paged<ListTag>>('/tags/', { query: { query, offset: pageParam, limit: 100, fields: LIST_FIELDS } }),
    getNextPageParam: (last) => (last.offset + last.results.length < last.total ? last.offset + last.results.length : undefined),
  });
  const found = useInfiniteTagSuggestions<ListTag>(debounced, { type: type === 'all' ? undefined : type, fields: LIST_FIELDS, enabled: fuzzy });
  const list = fuzzy ? found : browse;
  const rows: (ListTag & { matchedName?: string })[] = (fuzzy ? found.data?.pages.flatMap((p) => p.results) : browse.data?.pages.flatMap((p) => p.results)) ?? [];

  // More tags load as the end of the list comes near. After a failure the button takes over.
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = list;
  const listEnd = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = listEnd.current;
    if (!el || !hasNextPage || isFetchingNextPage || isFetchNextPageError) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && fetchNextPage(), { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  // New tags get the default category on their own, so only a chosen one is worth showing.
  const typeLabel = (t: ListTag) => {
    const chosen = t.type === 'general' && categories.some((c) => c.name === t.category && !c.default);
    return chosen ? `${TYPE_SINGULAR[t.type]} > ${t.category}` : TYPE_SINGULAR[t.type];
  };

  const select = (name: string | null) => {
    setCreating(false);
    const next = new URLSearchParams(params);
    if (name) next.set('tag', name);
    else next.delete('tag');
    setParams(next, { replace: true, preventScrollReset: true });
  };
  const setView = (v: 'tags' | 'categories') => {
    const next = new URLSearchParams();
    if (v === 'categories') next.set('view', v);
    setParams(next);
  };

  return (
    <Page className={s.page}>
      <PageHeader
        title="Tags"
        tabs={
          <Segmented
            label="View"
            options={[
              { value: 'tags', label: 'Tags' },
              { value: 'categories', label: 'General categories' },
            ]}
            value={view}
            onChange={setView}
          />
        }
        main={
          view === 'tags' &&
          can('tags:create') && {
            label: 'New tag',
            icon: <Plus size={phone ? 22 : 14} aria-hidden />,
            onClick: () => {
              select(null);
              setCreating(true);
            },
          }
        }
      />

      {view === 'categories' ? (
        <CategoriesView />
      ) : (
        <>
          <div className={s.toolbar}>
            <TextField
              label="Find a tag"
              icon={<Search size={14} aria-hidden />}
              placeholder="Find a tag or alias"
              value={needle}
              onChange={(e) => setNeedle(e.target.value)}
              className={s.find}
              fieldClassName={s.findField}
            />
            <div className={s.types} role="group" aria-label="Type">
              {(['all', ...TAG_TYPES] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={type === t}
                  className={cx(s.typeBtn, type === t && s.typeOn)}
                  style={{ color: t === 'all' ? undefined : TYPE_COLOR[t] }}
                  onClick={() => setType(t)}
                >
                  {t === 'all' ? 'All' : TYPE_SINGULAR[t]} <span className={s.count}>{short(counts[t])}</span>
                </button>
              ))}
            </div>
            <label className={s.sort}>
              Sort
              <Select value={sort} onChange={(e) => setSort(e.target.value)} disabled={fuzzy} title={fuzzy ? 'Best matches come first while finding a tag' : undefined}>
                {SORTS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </label>
          </div>

          <div className={s.split}>
            <div className={s.tableWrap}>
              {list.isPending ? (
                <Spinner />
              ) : list.isLoadingError ? (
                <ErrorBox error={list.error} />
              ) : rows.length === 0 ? (
                <EmptyState title="No tags found" />
              ) : (
                <table className={s.table}>
                  <thead>
                    <tr>
                      <th className={s.colName}>Name</th>
                      <th className={s.wide}>Aliases</th>
                      <th className={s.colType}>Type</th>
                      <th className={cx(s.num, s.colItems)}>Items</th>
                      <th className={s.wide}>Implies</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((t) => {
                      const name = t.names[0]!;
                      const on = selected?.toLowerCase() === name.toLowerCase();
                      return (
                        // The whole row opens the tag; the name stays the button for the keyboard.
                        <tr key={name} className={cx(s.row, on && s.rowOn)} onClick={(e) => !(e.target as HTMLElement).closest('button, a') && select(name)}>
                          <td title={name}>
                            <button type="button" className={s.nameBtn} style={{ color: TYPE_COLOR[t.type] }} onClick={() => select(name)} aria-current={on || undefined}>
                              <Highlight text={name} positions={fuzzy && t.matchedName === name ? matchPositions(debounced, name) : undefined} />
                            </button>
                          </td>
                          <td className={cx(s.dim, s.wide)} title={t.names.slice(1).join(', ') || undefined}>
                            {t.names.slice(1).map((alias, i) => (
                              <span key={alias}>
                                {i > 0 && ', '}
                                <Highlight text={alias} positions={fuzzy && t.matchedName === alias ? matchPositions(debounced, alias) : undefined} />
                              </span>
                            ))}
                          </td>
                          <td className={s.dim} title={typeLabel(t)}>{typeLabel(t)}</td>
                          <td className={cx(s.num, s.dim)}>{t.usages.toLocaleString()}</td>
                          <td className={cx(s.dim, s.wide)} title={t.implications.map((x) => x.names[0]).join(', ') || undefined}>
                            <div className={s.implied}>
                              {t.implications.slice(0, MAX_IMPLIED).map((x, i, shown) => (
                                <span key={x.names[0]} className={s.impliedName}>
                                  <button type="button" className={s.nameBtn} style={{ color: TYPE_COLOR[x.type] }} onClick={() => select(x.names[0]!)}>
                                    {x.names[0]}
                                  </button>
                                  {i < shown.length - 1 && ','}
                                </span>
                              ))}
                              {t.implications.length > MAX_IMPLIED && <span className={s.impliedMore}>+{t.implications.length - MAX_IMPLIED}</span>}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {hasNextPage && (
                <div ref={listEnd} className={s.more}>
                  {isFetchNextPageError && !isFetchingNextPage ? (
                    <>
                      <ErrorBox error={list.error} />
                      <Button size="sm" onClick={() => fetchNextPage()}>
                        Try again
                      </Button>
                    </>
                  ) : (
                    <Spinner />
                  )}
                </div>
              )}
            </div>
            <aside aria-label="Tag details" className={cx(s.detail, !creating && !selected && s.detailEmpty)}>
              {creating ? (
                <TagDetail key="new" name={null} categories={categories} onSaved={(n) => select(n)} onClose={() => setCreating(false)} />
              ) : selected ? (
                <TagDetail key={selected} name={selected} categories={categories} onSaved={(n) => select(n)} onClose={() => select(null)} />
              ) : (
                <p className={s.hint}>No tag selected</p>
              )}
            </aside>
          </div>
        </>
      )}
    </Page>
  );
}
