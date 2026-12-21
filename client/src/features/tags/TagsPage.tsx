import { useInfiniteQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { get } from '@/api/client';
import { useCan } from '@/api/queries';
import type { Paged, Tag, TagType } from '@/api/types';
import { TAG_TYPES } from '@/api/types';
import { Button, cx, EmptyState, ErrorBox, Highlight, Segmented, Select, Spinner, TextField } from '@/components/ui';
import { Page, PageHeader } from '@/components/ui/PageHeader';
import { useTagCategories } from '@/features/search/FiltersPanel';
import { useTagTypeCounts } from './api';
import { CategoriesView } from './CategoriesView';
import { TagDetail } from './TagDetail';
import { matchPositions, useInfiniteTagSuggestions } from './suggest';
import { TYPE_COLOR, TYPE_SINGULAR } from './tagMeta';
import s from './TagsPage.module.css';

type ListTag = Pick<Tag, 'names' | 'type' | 'category' | 'usages'>;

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
    queryKey: ['tags', query],
    enabled: !fuzzy,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      get<Paged<ListTag>>('/tags/', { query: { query, offset: pageParam, limit: 100, fields: 'names,type,category,usages' } }),
    getNextPageParam: (last) => (last.offset + last.results.length < last.total ? last.offset + last.results.length : undefined),
  });
  const found = useInfiniteTagSuggestions<ListTag>(debounced, { type: type === 'all' ? undefined : type, fields: 'names,type,category,usages', enabled: fuzzy });
  const list = fuzzy ? found : browse;
  const rows: (ListTag & { matchedName?: string })[] = (fuzzy ? found.data?.pages.flatMap((p) => p.results) : browse.data?.pages.flatMap((p) => p.results)) ?? [];

  const select = (name: string | null) => {
    setCreating(false);
    const next = new URLSearchParams(params);
    if (name) next.set('tag', name);
    else next.delete('tag');
    setParams(next, { replace: true });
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
        meta={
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
        actions={
          view === 'tags' &&
          can('tags:create') && (
            <Button
              variant="primary"
              icon={<Plus size={14} aria-hidden />}
              onClick={() => {
                select(null);
                setCreating(true);
              }}
            >
              New tag
            </Button>
          )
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
              ) : list.isError ? (
                <ErrorBox error={list.error} />
              ) : rows.length === 0 ? (
                <EmptyState title="No tags found" />
              ) : (
                <table className={s.table}>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Type</th>
                      <th>Category</th>
                      <th className={s.num}>Items</th>
                      <th>Aliases</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((t) => {
                      const name = t.names[0]!;
                      const on = selected?.toLowerCase() === name.toLowerCase();
                      return (
                        // The whole row opens the tag; the name stays the button for the keyboard.
                        <tr key={name} className={cx(s.row, on && s.rowOn)} onClick={(e) => !(e.target as HTMLElement).closest('button, a') && select(name)}>
                          <td>
                            <button type="button" className={s.nameBtn} style={{ color: TYPE_COLOR[t.type] }} onClick={() => select(name)} aria-current={on || undefined}>
                              <Highlight text={name} positions={fuzzy && t.matchedName === name ? matchPositions(debounced, name) : undefined} />
                            </button>
                          </td>
                          <td className={s.dim}>{TYPE_SINGULAR[t.type]}</td>
                          <td className={s.dim}>{t.type === 'general' ? t.category : ''}</td>
                          <td className={cx(s.num, s.dim)}>{t.usages.toLocaleString()}</td>
                          <td className={s.dim}>
                            {t.names.slice(1).map((alias, i) => (
                              <span key={alias}>
                                {i > 0 && ', '}
                                <Highlight text={alias} positions={fuzzy && t.matchedName === alias ? matchPositions(debounced, alias) : undefined} />
                              </span>
                            ))}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {list.hasNextPage && (
                <div className={s.more}>
                  <Button size="sm" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>
                    {list.isFetchingNextPage ? 'Loading…' : 'Show more'}
                  </Button>
                </div>
              )}
            </div>
            <aside aria-label="Tag details" className={s.detail}>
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
