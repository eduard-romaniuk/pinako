import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { Search, Tag as TagIcon, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { get } from '@/api/client';
import { useCan, useFolders } from '@/api/queries';
import type { Item, Paged, Tag } from '@/api/types';
import { useBackCloses } from '@/lib/backCloses';
import { useIsPhone } from '@/lib/device';
import { cx, Highlight, IconButton, Kbd } from '@/components/ui';
import { FolderGlyph } from '@/features/folders/FolderGlyph';
import { tagHref } from '@/features/tags/tagHref';
import { matchPositions, parseTagNeedle, useInfiniteTagSuggestions } from '@/features/tags/suggest';
import { TYPE_COLOR, TYPE_SINGULAR } from '@/features/tags/tagMeta';
import { thumbSrc } from '@/lib/media';
import { folderRows, itemNameQuery, stepIndex, stepTab, TABS, type GoToTab } from './goto';
import { closeGoTo, useGoToOpen } from './store';
import s from './GoToDialog.module.css';
import { useShortcutContext } from '@/lib/shortcuts';

type ListTag = Pick<Tag, 'names' | 'type' | 'usages'>;
type ListItem = Pick<Item, 'id' | 'name' | 'thumbnailUrl' | 'creationTime' | 'folders'>;
const TAG_FIELDS = 'names,type,usages';
const ITEM_FIELDS = 'id,name,thumbnailUrl,creationTime,folders';
const PAGE = 50;

/** A result row: where it goes and how it looks. */
interface Row {
  key: string;
  href: string;
  node: ReactNode;
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

const pageParam = (last: { offset: number; results: unknown[]; total: number }) =>
  last.offset + last.results.length < last.total ? last.offset + last.results.length : undefined;

const itemDate = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Ctrl + J: jump to a folder, tag or item. Rendered once by the app shell. */
export function GoToDialog() {
  const open = useGoToOpen();
  return open ? <Dialog /> : null;
}

function Dialog() {
  useShortcutContext('goto');
  useBackCloses(useIsPhone(), closeGoTo);
  const can = useCan();
  const tabs = useMemo(() => TABS.filter((t) => can(t.privilege)), [can]);
  const [tab, setTab] = useState<GoToTab>(tabs[0]?.id ?? 'folders');
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const debounced = useDebounced(text, 150);
  const navigate = useNavigate();
  const listRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const meta = TABS.find((t) => t.id === tab)!;

  const folders = useFolders();
  const tagNeedle = parseTagNeedle(debounced).needle;
  const tagList = useInfiniteQuery({
    queryKey: ['goto', 'tags'],
    enabled: tab === 'tags' && !tagNeedle,
    initialPageParam: 0,
    queryFn: ({ pageParam: offset }) =>
      get<Paged<ListTag>>('/tags/', { query: { query: 'sort:name', offset, limit: PAGE, fields: TAG_FIELDS } }),
    getNextPageParam: pageParam,
    staleTime: 30_000,
  });
  const tagSuggest = useInfiniteTagSuggestions<ListTag>(debounced, {
    fields: TAG_FIELDS,
    pageSize: PAGE,
    enabled: tab === 'tags' && !!tagNeedle,
  });
  const itemQuery = itemNameQuery(debounced);
  const items = useInfiniteQuery({
    queryKey: ['goto', 'items', itemQuery],
    enabled: tab === 'items',
    initialPageParam: 0,
    queryFn: ({ pageParam: offset }) =>
      get<Paged<ListItem>>('/items/', { query: { query: itemQuery, offset, limit: PAGE, fields: ITEM_FIELDS } }),
    getNextPageParam: pageParam,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
  const paged = tab === 'tags' ? (tagNeedle ? tagSuggest : tagList) : tab === 'items' ? items : null;

  const rows: Row[] = useMemo(() => {
    if (tab === 'folders') {
      return folderRows(folders.data ?? [], text).map((r) => ({
        key: `f${r.folder.id}`,
        href: `/folder/${r.folder.id}`,
        node: (
          <>
            {Array.from({ length: r.depth }, (_, d) => (
              <span key={d} className={s.guide} style={{ left: 18 + d * 20 }} aria-hidden />
            ))}
            <span className={s.indent} style={{ width: r.depth * 20 }} />
            <FolderGlyph folder={r.folder} size={15} />
            <span className={s.name}>
              <Highlight text={r.folder.name} positions={r.positions} />
            </span>
            {r.folder.itemCount !== null && <span className={r.path ? s.count : `${s.count} ${s.end}`}>{r.folder.itemCount.toLocaleString('en-US')}</span>}
            {r.path && <span className={s.path}>{r.path}</span>}
          </>
        ),
      }));
    }
    if (tab === 'tags') {
      const results = (tagNeedle ? tagSuggest.data : tagList.data)?.pages.flatMap((p) => p.results) ?? [];
      return results.map((t) => {
        const name = t.names[0]!;
        const shown = 'matchedName' in t && typeof t.matchedName === 'string' ? t.matchedName : name;
        return {
          key: `t${name}`,
          href: tagHref(name, t.type),
          node: (
            <>
              <TagIcon size={15} aria-hidden color={TYPE_COLOR[t.type]} style={{ flex: 'none' }} />
              <span className={s.name}>
                <Highlight text={shown} positions={tagNeedle ? matchPositions(debounced, shown) : undefined} />
                {shown !== name && <span className={s.alias}> → {name}</span>}
              </span>
              <span className={s.count}>{t.usages.toLocaleString('en-US')}</span>
              <span className={s.path}>{TYPE_SINGULAR[t.type]}</span>
            </>
          ),
        };
      });
    }
    const results = items.data?.pages.flatMap((p) => p.results) ?? [];
    const words = debounced.trim().toLowerCase();
    return results.map((it) => {
      const name = it.name ?? `Item ${it.id}`;
      const at = words ? name.toLowerCase().indexOf(words) : -1;
      const folder = it.folders[0]?.name;
      return {
        key: `i${it.id}`,
        href: `/item/${it.id}`,
        node: (
          <>
            <img className={s.thumb} src={thumbSrc(it.thumbnailUrl)} alt="" loading="lazy" />
            <span className={s.itemText}>
              <span className={s.name}>
                <Highlight text={name} positions={at >= 0 ? Array.from({ length: words.length }, (_, i) => at + i) : undefined} />
              </span>
              <span className={s.itemMeta}>
                {itemDate(it.creationTime)}
                {folder && ` · ${folder}`}
              </span>
            </span>
          </>
        ),
      };
    });
  }, [tab, folders.data, text, tagNeedle, tagSuggest.data, tagList.data, items.data, debounced]);

  const current = Math.min(active, Math.max(rows.length - 1, 0));

  // Keep the highlighted row in view; load more when it nears the end.
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${current}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [current]);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !paged) return;
    const io = new IntersectionObserver((e) => {
      if (e[0]?.isIntersecting && paged.hasNextPage && !paged.isFetchingNextPage) void paged.fetchNextPage();
    }, { root: listRef.current, rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, [paged, rows.length]);

  const go = (row: Row | undefined, newTab: boolean) => {
    if (!row) return;
    if (newTab) {
      window.open(row.href, '_blank', 'noopener');
      return;
    }
    closeGoTo();
    navigate(row.href);
  };

  const switchTab = (t: GoToTab) => {
    setTab(t);
    setActive(0);
    listRef.current?.scrollTo({ top: 0 });
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      switchTab(stepTab(tabs.map((t) => t.id), tab, e.shiftKey ? -1 : 1));
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(stepIndex(current, e.key === 'ArrowDown' ? 1 : -1, rows.length));
    } else if (e.key === 'PageDown' || e.key === 'PageUp') {
      e.preventDefault();
      const by = e.key === 'PageDown' ? 10 : -10;
      setActive(Math.max(0, Math.min(rows.length - 1, current + by)));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(rows[current], e.ctrlKey || e.metaKey);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeGoTo();
    }
  };

  const loading = tab === 'folders' ? folders.isPending : (paged?.isPending ?? false);

  return (
    <div className={s.backdrop} onMouseDown={closeGoTo}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Go to"
        className={s.dialog}
        onMouseDown={(e) => e.stopPropagation()}
        // Keys typed here never reach the page's own shortcuts (Esc on the item page etc.).
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className={s.search}>
          <Search size={17} aria-hidden className={s.searchIcon} />
          <input
            className={s.input}
            aria-label={meta.placeholder}
            placeholder={meta.placeholder}
            value={text}
            autoFocus
            spellCheck={false}
            autoComplete="off"
            role="combobox"
            aria-expanded="true"
            aria-controls="goto-list"
            aria-activedescendant={rows.length ? `goto-row-${current}` : undefined}
            onChange={(e) => {
              setText(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKey}
          />
          <IconButton label="Close" bare onClick={closeGoTo}>
            <X size={16} aria-hidden />
          </IconButton>
        </div>
        <div role="tablist" aria-label="What to find" className={s.tabs}>
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={t.id === tab}
              tabIndex={-1}
              className={cx(s.tab, t.id === tab && s.tabOn)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => switchTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div ref={listRef} id="goto-list" role="listbox" aria-label={meta.label} className={s.list}>
          {rows.map((row, i) => (
            <Link
              key={row.key}
              id={`goto-row-${i}`}
              data-index={i}
              role="option"
              aria-selected={i === current}
              to={row.href}
              tabIndex={-1}
              className={cx(tab === 'items' ? s.itemRow : s.row, i === current && s.active)}
              onMouseMove={() => i !== current && setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
                closeGoTo();
              }}
            >
              {row.node}
            </Link>
          ))}
          {!loading && rows.length === 0 && <div className={s.empty}>{text.trim() ? meta.noMatch : meta.none}</div>}
          <div ref={sentinelRef} className={s.sentinel} />
        </div>
        <div className={cx(s.footer, 'key-hint')}>
          <span>
            Switch <Kbd>Tab</Kbd>
          </span>
          <span>
            Move <Kbd>↑</Kbd> <Kbd>↓</Kbd>
          </span>
          <span>
            Open <Kbd>↵</Kbd>
          </span>
          <span className={s.close}>
            Close <Kbd>Esc</Kbd>
          </span>
        </div>
      </div>
    </div>
  );
}
