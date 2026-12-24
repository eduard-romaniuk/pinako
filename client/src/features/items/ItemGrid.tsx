import { ArrowDown, ArrowUp, Check, ZoomIn } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router';
import { cx, Spinner } from '@/components/ui';
import { FadeImg } from '@/components/ui/FadeImg';
import { useItemMenu, type ItemMenuTarget } from '@/features/share/ItemMenu';
import { setDragOut } from '@/features/share/share';
import { artFormat } from '@/lib/artFiles';
import { useIsTouch } from '@/lib/device';
import { byFinger } from '@/lib/longPress';
import { mediaUrl } from '@/lib/media';
import { useInfo } from '@/api/queries';
import { usePrefHoverZoom, usePrefThumbnails } from '@/lib/prefs';
import { HoverZoom } from './HoverZoom';
import { Lightbox } from './Lightbox';
import { NoPreview } from './NoPreview';
import { layout, stepSize, TILE_GAP, type LayoutKind } from './layout';
import s from './ItemGrid.module.css';
import { useKeepPlace } from './useKeepPlace';
import type { ListItem } from './useItemSearch';
import type { Rect } from './zoomRect';
import { neighbour, type Direction, type Mods } from './selection';
import { ITEMS_TYPE } from '@/features/folders/useItemDrop';
import { needsLarge, useDevicePixelRatio } from './thumbnail';
import { cropStyle, zoomedBox, type ThumbCrop } from './thumbCrop';
import { ContextMenu } from '@/components/ui/ContextMenu';
import { formatBytes } from '@/lib/format';
import { COLUMN_GAP, COLUMNS, extensionOf, formatAdded, headerDir, headerSort, nameParts, toggleColumn, visibleColumns, type Column, type ColumnId } from './listColumns';
import { TAG_COLOR } from '@/features/search/query';
import { matches } from '@/lib/shortcuts';

export interface ItemGridProps {
  items: ListItem[];
  kind: LayoutKind;
  size: number;
  /** The phone layout: this many tiles across instead of `size`, and only names in the List layout. */
  columns?: number;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  /** Link target for an item (keeps the list context for prev/next). */
  href: (item: ListItem) => string;
  /** Router state for item links (lets the item page go back to this list). */
  linkState?: unknown;
  selected?: ReadonlySet<number>;
  /** The selected item that Enter opens and arrow keys move from. */
  anchor?: number | null;
  /**
   * A click on a tile selects (plain, Ctrl/Cmd, Shift as in the file manager).
   * With a finger a tap opens the item instead, and a long press starts
   * selecting: from then on taps add and remove tiles.
   */
  onSelectClick?: (item: ListItem, mods: Mods) => void;
  /** Arrow keys: select this item instead (`extend` with Shift). */
  onMove?: (id: number, extend: boolean) => void;
  /** A click on empty space between tiles. */
  onClearClick?: () => void;
  /** The item shown large over the list, if any. */
  lightbox: number | null;
  onLightbox: (id: number | null) => void;
  /** Scrolled into view once it is loaded (the item you came back from). */
  scrollTo?: number | null;
  /** Drag a box over empty space to select the items it touches. */
  onBoxSelect?: (ids: number[], additive: boolean) => void;
  /** Ctrl + wheel over the grid, or Ctrl+= / Ctrl+-, asks for a new tile size. */
  onSizeChange?: (size: number) => void;
  /** The list's total, for the lightbox's position. */
  total?: number;
  /** The List layout's columns and the sort its headers change. */
  list?: ListOptions;
  /** What the right-click menu needs from the list: its kind, E, and what to do after items leave it. */
  menu?: Pick<ItemMenuTarget, 'context' | 'addTags' | 'onGone'>;
}

export interface ListOptions {
  columns: ColumnId[];
  onColumnsChange: (columns: ColumnId[]) => void;
  sort: string;
  onSortChange: (token: string) => void;
}

/** What a finger's tap does to a selection: adds the tile or takes it out. */
const TOGGLE: Mods = { shiftKey: false, ctrlKey: true, metaKey: false };

/** Wheel distance (px) per size step; touchpad pinches send many small deltas. */
const WHEEL_STEP = 50;
/** How long (ms) the cursor rests on the magnifier icon before the preview opens. */
const ZOOM_DELAY = 150;

/**
 * A tile's image: the small thumbnail, with the large one on top once the
 * tile needs it. A tile keeps the large one after it got it (it's loaded
 * and cached), and stays on the small one if the large file is missing.
 */
function TileImage({ item, large, crop }: { item: ListItem; large: boolean; crop: ThumbCrop | null }) {
  const [wanted, setWanted] = useState(large);
  const [state, setState] = useState<'loading' | 'loaded' | 'shown' | 'failed'>('loading');
  // The thumbnail's own size: a custom thumbnail can have another shape than the item.
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    if (large) setWanted(true);
  }, [large]);
  // From onLoad, or at once for a thumbnail already in the cache.
  const measure = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth && img.naturalHeight) setNatural({ w: img.naturalWidth, h: img.naturalHeight });
  }, []);
  const showLarge = wanted && state !== 'failed';
  const cropped = crop && natural ? cropStyle(crop, natural.w, natural.h) : undefined;
  if (!item.thumbnailUrl) return <NoPreview mimeType={item.mimeType} />;
  return (
    <>
      <FadeImg
        src={mediaUrl(item.thumbnailUrl)}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        // Hidden once the large one is fully in, so transparent parts don't show both.
        style={{ ...cropped, ...(showLarge && state === 'shown' ? { visibility: 'hidden' } : undefined) }}
        ref={measure}
        onLoad={(e) => measure(e.currentTarget)}
      />
      {showLarge && (
        <img
          style={cropped}
          className={cx(s.large, (state === 'loaded' || state === 'shown') && s.largeOn)}
          src={mediaUrl(item.largeThumbnailUrl)}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setState('loaded')}
          onTransitionEnd={() => setState('shown')}
          onError={() => setState('failed')}
        />
      )}
    </>
  );
}

/** Fills a tile with the image's dominant colour until its thumbnail is in. */
function placeholder(item: ListItem): CSSProperties | undefined {
  return item.dominantColor ? ({ '--placeholder': item.dominantColor } as CSSProperties) : undefined;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

export function ItemGrid({ items, kind, size, columns: across, hasMore, loadingMore, onLoadMore, href, selected, anchor, onSelectClick, onMove, lightbox, onLightbox: setLightbox, onClearClick, scrollTo, onBoxSelect, linkState, onSizeChange, total, list, menu }: ItemGridProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const navigate = useNavigate();
  const touch = useIsTouch();
  const itemMenu = useItemMenu();
  const area = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const sizes = useMemo(() => items.map((p) => ({ width: p.canvasWidth, height: p.canvasHeight })), [items]);
  const { boxes, height } = useMemo(() => layout(kind, sizes, width, size, TILE_GAP, across), [kind, sizes, width, size, across]);
  const [thumbnails] = usePrefThumbnails();
  const dpr = useDevicePixelRatio();
  const smallSize = useInfo().data?.config.thumbnailSize ?? 600;
  const isList = kind === 'list';
  const columns = useMemo(() => (isList ? visibleColumns(across ? [] : (list?.columns ?? []), width) : []), [isList, list?.columns, width, across]);
  const tracks = columns.map((c) => c.track).join(' ');

  useKeepPlace(ref, boxes, width, !!across);

  // Load the next page when the end of the list comes near.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && onLoadMore(), {
      rootMargin: '1200px 0px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, onLoadMore, items.length]);

  // Ctrl + wheel and Ctrl+= / Ctrl+- change the tile size instead of zooming
  // the page (Shortcuts blocks browser zoom app-wide).
  const step = useRef<(dir: 1 | -1) => void>(() => {});
  step.current = (dir) => {
    if (!onSizeChange) return;
    const next = stepSize(kind, width, size, dir, TILE_GAP);
    if (next !== size) onSizeChange(next);
  };
  const enabled = !!onSizeChange && !isList;
  useEffect(() => {
    const el = area.current;
    if (!el || !enabled) return;
    let acc = 0;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const dy = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 16 : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? e.deltaY * 400 : e.deltaY;
      if (Math.sign(dy) !== Math.sign(acc)) acc = 0;
      acc += dy;
      if (Math.abs(acc) < WHEEL_STEP) return;
      step.current(acc < 0 ? 1 : -1); // wheel up = bigger tiles
      acc = 0;
    };
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const dir = e.key === '=' || e.key === '+' || e.code === 'NumpadAdd' ? 1 : e.key === '-' || e.code === 'NumpadSubtract' ? -1 : 0;
      if (!dir) return;
      e.preventDefault();
      step.current(dir);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    return () => {
      el.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
    };
  }, [enabled]);

  const open = useCallback((p: ListItem) => navigate(href(p), { state: linkState }), [navigate, href, linkState]);

  // Arrow keys move the selection, Enter opens the selected item.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (!onMove || e.defaultPrevented || !items.length) return;
    const t = e.target as HTMLElement | null;
    if (t?.closest('input, textarea, select, [contenteditable], [role="button"]') || document.querySelector('[role="dialog"]')) return;
    if (lightbox !== null) return;
    const index = anchor == null ? -1 : items.findIndex((p) => p.id === anchor);
    if (matches(e, 'itemList.lightbox')) {
      if (index < 0 || (t && !t.closest('[data-tile]') && t.closest('a, button'))) return;
      e.preventDefault();
      closeZoom();
      setLightbox(items[index]!.id);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter') {
      // Other links and buttons keep their own Enter; a focused tile opens the selected item.
      if (index < 0 || (t && !t.closest('[data-tile]') && t.closest('a, button'))) return;
      e.preventDefault();
      open(items[index]!);
      return;
    }
    const dir = ({ ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' } as Record<string, Direction>)[e.key];
    if (!dir || (isList && (dir === 'left' || dir === 'right'))) return;
    e.preventDefault();
    const next = index < 0 ? 0 : neighbour(boxes, index, dir);
    const item = items[next];
    if (!item) return;
    onMove(item.id, e.shiftKey);
    document.querySelector(`[data-item="${item.id}"]`)?.scrollIntoView({ block: 'nearest' });
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Back from the item page: show the item you were on.
  const scrolled = useRef(false);
  const target = scrollTo != null && boxes.length ? items.findIndex((p) => p.id === scrollTo) : -1;
  useEffect(() => {
    if (scrolled.current || target < 0 || !width) return;
    scrolled.current = true;
    requestAnimationFrame(() => document.querySelector(`[data-item="${scrollTo}"]`)?.scrollIntoView({ block: 'nearest' }));
  }, [target, width, scrollTo]);

  const [band, setBand] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  // Hover zoom: resting on a tile's magnifier icon shows the whole image.
  const [hoverZoom] = usePrefHoverZoom();
  const [zoom, setZoom] = useState<{ item: ListItem; tile: Rect } | null>(null);
  const zoomTimer = useRef<number>(undefined);
  const closeZoom = useCallback(() => {
    window.clearTimeout(zoomTimer.current);
    setZoom(null);
  }, []);
  useEffect(() => closeZoom, [closeZoom]);
  const startZoom = (item: ListItem, e: React.MouseEvent<HTMLElement>) => {
    if (band || e.buttons) return;
    const tile = e.currentTarget.closest('[data-tile]');
    if (!tile) return;
    window.clearTimeout(zoomTimer.current);
    zoomTimer.current = window.setTimeout(() => {
      const r = tile.getBoundingClientRect();
      setZoom({ item, tile: { x: r.left, y: r.top, w: r.width, h: r.height } });
    }, ZOOM_DELAY);
  };

  const startBand = (e: React.MouseEvent<HTMLDivElement>) => {
    // Menus and pickers drawn in portals pass their clicks up through React, not the page.
    if (!e.currentTarget.contains(e.target as Node)) return;
    if (byFinger() || !onBoxSelect || e.button !== 0 || (e.target as HTMLElement).closest('[data-tile]')) return;
    const el = ref.current;
    if (!el) return;
    e.preventDefault();
    const origin = el.getBoundingClientRect();
    const sx = e.clientX - origin.left;
    const sy = e.clientY - origin.top;
    const additive = e.ctrlKey || e.metaKey || e.shiftKey;
    let dragged = false;
    const move = (ev: MouseEvent) => {
      const r = el.getBoundingClientRect();
      const cx2 = ev.clientX - r.left;
      const cy2 = ev.clientY - r.top;
      const box = { x: Math.min(sx, cx2), y: Math.min(sy, cy2), w: Math.abs(cx2 - sx), h: Math.abs(cy2 - sy) };
      setBand(box);
      if (box.w < 4 && box.h < 4) return;
      dragged = true;
      const hit = items.filter((_, i) => {
        const b = boxes[i];
        return b && b.x < box.x + box.w && b.x + b.w > box.x && b.y < box.y + box.h && b.y + b.h > box.y;
      });
      onBoxSelect(hit.map((p) => p.id), additive);
    };
    const up = () => {
      setBand(null);
      if (!dragged && !additive) onClearClick?.();
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  return (
    <div ref={area} className={s.area} onMouseDown={startBand}>
      {isList && list && !across && <ListHeader columns={columns} tracks={tracks} options={list} />}
      <div ref={ref} className={s.wrap} style={{ height }}>
        {band && <div className={s.band} style={{ left: band.x, top: band.y, width: band.w, height: band.h }} />}
        {items.map((p, i) => {
          const b = boxes[i];
          if (!b) return null;
          const isSel = selected?.has(p.id) ?? false;
          // Only square tiles are cropped; masonry and rows show the whole image.
          const crop = kind === 'grid' ? (p.thumbnailCrop ?? null) : null;
          return (
            <div key={p.id} data-tile data-item={p.id} className={cx(isList ? s.row : cx(s.tile, 'tile-edge'), isSel && s.selected)} style={{ left: b.x, top: b.y, width: b.w, height: b.h, ...placeholder(p) }}>
              {!isList && <TileImage item={p} crop={crop} large={thumbnails === 'quality' && needsLarge(zoomedBox(b, crop), { width: p.canvasWidth, height: p.canvasHeight }, dpr, smallSize)} />}
              {touch && isSel && (
                <span className={s.check} aria-hidden>
                  <Check size={16} strokeWidth={2.6} />
                </span>
              )}
              {!isList && artFormat(p.mimeType) && <span className={s.badge}>{artFormat(p.mimeType)!.badge}</span>}
              <Link
                to={href(p)}
                state={linkState}
                className={isList ? s.rowLink : s.link}
                style={isList ? { gridTemplateColumns: tracks } : undefined}
                aria-label={touch && isSel ? `Item ${p.id}, selected` : `Item ${p.id}`}
                draggable={!touch}
                onDragStart={(e) => {
                  closeZoom();
                  const ids = isSel && selected ? [...selected] : [p.id];
                  e.dataTransfer.setData(ITEMS_TYPE, JSON.stringify(ids));
                  // Other apps get this tile's original file (one file per drag).
                  setDragOut(e.dataTransfer, p);
                  e.dataTransfer.effectAllowed = 'copyMove';
                }}
                onContextMenu={(e) => {
                  closeZoom();
                  if (byFinger() && onSelectClick) {
                    e.preventDefault();
                    if (!isSel) onSelectClick(p, TOGGLE);
                    return;
                  }
                  // The menu acts on what is selected: a tile outside the selection becomes it.
                  if (!isSel) onSelectClick?.(p, { shiftKey: false, ctrlKey: false, metaKey: false });
                  const selection = isSel && selected ? [...selected] : undefined;
                  itemMenu.menu(e, {
                    ...menu,
                    item: p,
                    open: () => open(p),
                    href: href(p),
                    view: () => {
                      closeZoom();
                      setLightbox(p.id);
                    },
                    selection,
                    selectionInbox: selection && items.filter((i) => selected!.has(i.id) && i.inbox).length,
                  });
                }}
                onClick={(e) => {
                  // A click selects; opening is a double-click or Enter.
                  if (!onSelectClick) return;
                  if (byFinger()) {
                    // Without a selection the link just opens.
                    if (!selected?.size) return;
                    e.preventDefault();
                    return onSelectClick(p, TOGGLE);
                  }
                  e.preventDefault();
                  onSelectClick(p, e);
                }}
                onDoubleClick={(e) => {
                  if (byFinger() || !onSelectClick || e.ctrlKey || e.metaKey || e.shiftKey) return;
                  e.preventDefault();
                  open(p);
                }}
              >
                {isList && columns.map((c) => <ListCell key={c.id} column={c} item={p} />)}
                {!isList && !touch && hoverZoom && p.previewUrl && (
                  <span className={s.zoom} aria-hidden onMouseEnter={(e) => startZoom(p, e)} onMouseLeave={closeZoom} onMouseDown={closeZoom}>
                    <ZoomIn size={14} strokeWidth={2.5} />
                  </span>
                )}
              </Link>
            </div>
          );
        })}
      </div>
      <div ref={sentinel} className={s.sentinel} />
      {itemMenu.element}
      {lightbox !== null && (
        <Lightbox
          items={items}
          startId={lightbox}
          total={total}
          hasMore={hasMore}
          onLoadMore={onLoadMore}
          onClose={(id) => {
            setLightbox(null);
            // On touch a selected item means selection mode.
            if (!touch) onMove?.(id, false);
            requestAnimationFrame(() => document.querySelector(`[data-item="${id}"]`)?.scrollIntoView({ block: 'nearest' }));
          }}
          onOpen={(p) => {
            setLightbox(null);
            open(p);
          }}
          onContextMenu={(e, p) => itemMenu.menu(e, { context: menu?.context, onGone: menu?.onGone, item: p, open: () => { setLightbox(null); open(p); }, href: href(p) })}
        />
      )}
      {zoom && <HoverZoom key={zoom.item.id} item={zoom.item} tile={zoom.tile} onClose={closeZoom} />}
      {loadingMore && (
        <div className={s.more}>
          <Spinner />
        </div>
      )}
    </div>
  );
}

/** The List layout's header: click sorts, right-click shows or hides columns. */
function ListHeader({ columns, tracks, options }: { columns: Column[]; tracks: string; options: ListOptions }) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  return (
    <div
      className={s.listHead}
      style={{ gridTemplateColumns: tracks, columnGap: COLUMN_GAP }}
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        setMenu({ x: e.clientX, y: e.clientY });
      }}
    >
      {columns.map((c) => {
        const dir = headerDir(options.sort, c);
        const next = headerSort(options.sort, c);
        const label = (
          <>
            {c.label}
            {dir === 'asc' && <ArrowUp size={13} aria-hidden className={s.sortArrow} />}
            {dir === 'desc' && <ArrowDown size={13} aria-hidden className={s.sortArrow} />}
          </>
        );
        return next === null ? (
          <span key={c.id} className={cx(s.headCell, c.align === 'right' && s.right)}>
            {label}
          </span>
        ) : (
          <button
            key={c.id}
            type="button"
            aria-pressed={!!dir}
            className={cx(s.headCell, s.sortable, dir && s.sorted, c.align === 'right' && s.right)}
            onClick={() => options.onSortChange(next)}
          >
            {label}
          </button>
        );
      })}
      {menu && (
        <ContextMenu
          at={menu}
          label="Columns"
          onClose={() => setMenu(null)}
          items={COLUMNS.map((c) => ({
            label: c.label,
            checked: c.id === 'name' || options.columns.includes(c.id),
            disabled: c.id === 'name',
            hint: c.id === 'name' ? 'Always shown' : undefined,
            onSelect: () => options.onColumnsChange(toggleColumn(options.columns, c.id)),
          }))}
        />
      )}
    </div>
  );
}

function ListCell({ column, item }: { column: Column; item: ListItem }) {
  switch (column.id) {
    case 'name': {
      const { base, ext } = nameParts(item);
      return (
        <span className={s.nameCell} title={`${base}.${ext}`}>
          <span className={cx(s.thumb, 'tile-edge')} style={placeholder(item)}>{item.thumbnailUrl && <TileImage item={item} large={false} crop={item.thumbnailCrop ?? null} />}</span>
          <span className={s.cellText}>
            <span className={s.name}>{base}</span>
            <span className={s.dim}>.{ext}</span>
          </span>
        </span>
      );
    }
    case 'tags': {
      const tags = item.tags ?? [];
      if (!tags.length) return <span className={cx(s.cellText, s.dim)}>–</span>;
      return (
        <span className={s.cellText} title={tags.map((t) => t.names[0]).join(', ')}>
          {tags.map((t, i) => (
            <span key={t.names[0]}>
              {i > 0 && <span className={s.dim}> · </span>}
              <span style={{ color: TAG_COLOR[t.type] }}>{t.names[0]}</span>
            </span>
          ))}
        </span>
      );
    }
    case 'dimensions':
      return <span className={s.cellText}>{item.canvasWidth && item.canvasHeight ? `${item.canvasWidth} × ${item.canvasHeight}` : '–'}</span>;
    case 'type':
      return <span className={s.cellText}>{extensionOf(item.mimeType)}</span>;
    case 'size':
      return <span className={cx(s.cellText, s.right)}>{item.fileSize ? formatBytes(item.fileSize) : '–'}</span>;
    case 'added':
      return <span className={s.cellText}>{item.creationTime ? formatAdded(item.creationTime) : '–'}</span>;
    case 'folders': {
      const folders = item.folders ?? [];
      if (!folders.length) return <span className={cx(s.cellText, s.dim)}>–</span>;
      const names = folders.map((f) => f.name).join(', ');
      return (
        <span className={s.cellText} title={names}>
          {names}
        </span>
      );
    }
  }
}
