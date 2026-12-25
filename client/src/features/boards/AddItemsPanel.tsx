import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Folder as FolderIcon, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { get } from '@/api/client';
import { useFolders } from '@/api/queries';
import type { Paged, Tag } from '@/api/types';
import { Button, cx, IconButton, Spinner } from '@/components/ui';
import { Popover } from '@/components/ui/Popover';
import { ResizeHandle } from '@/components/ui/ResizeHandle';
import { FolderPicker } from '@/features/folders/FolderPicker';
import { ITEMS_TYPE } from '@/features/folders/useItemDrop';
import { FilterChips, rememberTagType } from '@/features/search/FilterChips';
import { useTagCategories } from '@/features/search/FiltersPanel';
import { mergeTokens } from '@/features/search/query';
import { SearchInput } from '@/features/search/SearchInput';
import { useIsTouch } from '@/lib/device';
import { thumbSrc } from '@/lib/media';
import { clampWidth } from '@/lib/shellLayout';
import { folderPath } from '@/shell/folderTree';
import { addItemsQuery, commitField } from './addQuery';
import s from './AddItemsPanel.module.css';
import { BOARD_ITEM_FIELDS, type BoardItem } from './types';

const PAGE = 60;

/** The docked panel's width: dragged between min and max, remembered per device. */
export const ADD_PANEL = { min: 260, max: 480, initial: 300 } as const;

export interface AddItemsPanelProps {
  /** A column beside the board that pushes it (with a resize grip), or a card over it. */
  docked: boolean;
  width: number;
  onWidth: (width: number) => void;
  /** Items already on the board, marked on their tiles. */
  onBoard: ReadonlySet<number>;
  /** Put items on the board (the middle of the view). */
  onAdd: (items: BoardItem[]) => void;
  onClose: () => void;
}

/** Search the library and drag items onto the board (or double-click them). */
export function AddItemsPanel({ docked, width, onWidth, onBoard, onAdd, onClose }: AddItemsPanelProps) {
  const touch = useIsTouch();
  const [text, setText] = useState('');
  const [debounced, setDebounced] = useState('');
  // Filters picked from the suggestions or typed as syntax and entered; kept while the panel is open.
  const [chips, setChips] = useState<string[]>([]);
  const [folder, setFolder] = useState<number | null>(null);
  const [picked, setPicked] = useState<ReadonlyMap<number, BoardItem>>(new Map());
  const qc = useQueryClient();
  const categories = useTagCategories().data;
  const categoryNames = useMemo(() => categories?.map((c) => c.name), [categories]);
  const folders = useFolders().data;
  const folderLabel = useMemo(() => {
    const f = folder !== null ? folders?.find((x) => x.id === folder) : undefined;
    if (!f || !folders) return null;
    const byId = new Map(folders.map((x) => [x.id, x]));
    return [...folderPath(f, byId), f.name].join(' / ');
  }, [folder, folders]);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(text), 250);
    return () => clearTimeout(t);
  }, [text]);

  const query = addItemsQuery(folder, chips, debounced, categoryNames);
  const pickTag = (token: string, tag: Pick<Tag, 'names' | 'type'>) => {
    const next = mergeTokens(chips, [token]);
    rememberTagType(qc, chips, next, tag);
    setChips(next);
  };
  const submit = () => {
    const next = commitField(chips, text, categoryNames);
    setChips(next.chips);
    setText(next.text);
    setDebounced(next.text);
  };
  const list = useInfiniteQuery({
    queryKey: ['items', 'board-add', query],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => get<Paged<BoardItem>>('/items/', { query: { query, offset: pageParam, limit: PAGE, fields: BOARD_ITEM_FIELDS }, signal }),
    getNextPageParam: (last) => (last.offset + last.results.length < last.total && last.results.length > 0 ? last.offset + last.results.length : undefined),
    staleTime: 60_000,
  });
  const items = list.data?.pages.flatMap((p) => p.results) ?? [];
  const more = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list;
  useEffect(() => {
    const el = more.current;
    if (!el || !hasNextPage || isFetchingNextPage) return;
    const io = new IntersectionObserver((e) => e[0]?.isIntersecting && fetchNextPage(), { rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, items.length]);

  const toggle = (item: BoardItem, additive: boolean) =>
    setPicked((prev) => {
      const next = new Map(additive ? prev : []);
      if (additive && prev.has(item.id)) next.delete(item.id);
      else next.set(item.id, item);
      return next;
    });

  return (
    <aside className={cx(s.panel, docked && s.docked)} style={docked ? { width: clampWidth(width, ADD_PANEL) } : undefined} aria-label="Add items">
      {docked && <ResizeHandle label="Resize Add items" edge="right" width={clampWidth(width, ADD_PANEL)} limits={ADD_PANEL} onChange={onWidth} />}
      <div className={s.head}>
        <span className={s.title}>Add items</span>
        <IconButton label="Close" bare size="sm" onClick={onClose}>
          <X size={14} aria-hidden />
        </IconButton>
      </div>
      <form
        className={s.search}
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        onKeyDown={(e) => {
          // Backspace in an empty field takes off the last chip.
          if (e.key === 'Backspace' && !text && chips.length && e.target instanceof HTMLInputElement) setChips(chips.slice(0, -1));
        }}
      >
        <SearchInput label="Search the library" icon={<Search size={14} aria-hidden />} placeholder="Search the library" value={text} onValueChange={setText} onPickTag={pickTag} autoFocus={!touch} />
        <FilterChips tokens={chips} sort="" onChange={setChips} saveLabel={null} />
      </form>
      <div className={s.where}>
        <Popover
          className={s.whereGrow}
          matchWidth
          trigger={({ open, toggle }) => (
            <button type="button" className={s.whereButton} aria-label="Where to look" aria-expanded={open} onClick={toggle} title={folderLabel ?? undefined}>
              <FolderIcon size={14} aria-hidden />
              <span className={s.whereLabel}>{folderLabel ?? 'All items'}</span>
              <ChevronDown size={14} aria-hidden />
            </button>
          )}
        >
          {(close) => (
            <FolderPicker
              checked={folder !== null ? new Set([folder]) : undefined}
              onPick={(f) => {
                setFolder(f.id);
                close();
              }}
            />
          )}
        </Popover>
        {folder !== null && (
          <IconButton label="Look in all items" bare size="sm" onClick={() => setFolder(null)}>
            <X size={14} aria-hidden />
          </IconButton>
        )}
      </div>
      <div className={s.scroll}>
        {list.isPending && <Spinner />}
        <div className={s.tiles}>
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              className={cx(s.tile, 'tile-edge', picked.has(item.id) && s.picked)}
              title={item.name ?? `Item #${item.id}`}
              aria-pressed={picked.has(item.id)}
              data-touch-drag
              draggable
              onClick={(e) => toggle(item, touch || e.ctrlKey || e.metaKey || e.shiftKey)}
              onDoubleClick={() => !touch && onAdd([item])}
              onDragStart={(e) => {
                const ids = picked.has(item.id) ? [...picked.keys()] : [item.id];
                e.dataTransfer.setData(ITEMS_TYPE, JSON.stringify(ids));
                e.dataTransfer.effectAllowed = 'copy';
              }}
            >
              <img src={thumbSrc(item.thumbnailUrl)} alt="" draggable={false} loading="lazy" />
              {onBoard.has(item.id) && <span className={s.mark} aria-label="Already on the board" title="Already on the board" />}
            </button>
          ))}
        </div>
        {!list.isPending && items.length === 0 && <p className={s.note}>{folderLabel ? `Nothing matches in ${folderLabel}.` : 'Nothing matches.'}</p>}
        <div ref={more} style={{ height: 1 }} />
      </div>
      {picked.size > 0 && (
        <div className={s.foot}>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              onAdd([...picked.values()]);
              setPicked(new Map());
            }}
          >
            Add {picked.size} {picked.size === 1 ? 'item' : 'items'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPicked(new Map())}>
            Clear
          </Button>
        </div>
      )}
    </aside>
  );
}
