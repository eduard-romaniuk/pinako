import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query';
import { Pipette, Plus, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { get } from '@/api/client';
import { useCan, useFolders } from '@/api/queries';
import type { Paged, Tag, TagCategory, TagType, Unpaged, User } from '@/api/types';
import { TAG_TYPES } from '@/api/types';
import { Button, Chip, cx, Spinner, TextField } from '@/components/ui';
import { ResizeHandle } from '@/components/ui/ResizeHandle';
import { clampWidth, FILTERS, inspectorDocks, useFiltersWidth, useSidebarSpace, useWindowWidth } from '@/lib/shellLayout';
import { Popover } from '@/components/ui/Popover';
import { FolderGlyph } from '@/features/folders/FolderGlyph';
import { FolderPicker } from '@/features/folders/FolderPicker';
import { mediaUrl } from '@/lib/media';
import type { FilterState } from './query';
import { colorFilters, colorState, cycleColor, cycleFileType, cycleList, cycleToken, DEFAULT_TOLERANCE, extFilters, FILE_TYPES, fileTypeState, FLAGS, isColorToken, listFilters, listState, removeFromList, SHAPES, SIZES, SWATCHES, tagToken, tokenState, UNFILED, withColorTolerance, withIncludedColor, withExtensions, withList, DATE_PRESETS, dateFilter, dateSummary, summarize, withDate } from './query';
import { useInfiniteTagSuggestions } from '@/features/tags/suggest';
import { TagMatchName } from '@/features/tags/TagMatchName';
import { FoldSection, type FoldProps } from './FoldSection';
import { SourceSection } from './SourceSection';
import s from './FiltersPanel.module.css';

// one empty list for every render, so memos that depend on it hold
const NO_CATEGORIES: never[] = [];

const TYPE_LABEL: Record<TagType, string> = { artist: 'Artist', series: 'Series', character: 'Characters', general: 'General', meta: 'Meta' };
const TYPE_COLOR: Record<TagType, string> = {
  artist: 'var(--tag-artist)',
  series: 'var(--tag-series)',
  character: 'var(--tag-character)',
  general: 'var(--tag-general)',
  meta: 'var(--tag-meta)',
};

type ListTag = Pick<Tag, 'names' | 'type' | 'category' | 'usages'> & { matchedName?: string };
const TAG_FIELDS = 'names,type,category,usages';

export function useTagCategories() {
  return useQuery({
    queryKey: ['tagCategories'],
    queryFn: () => get<Unpaged<TagCategory>>('/tag-categories').then((r) => r.results),
    staleTime: 5 * 60_000,
  });
}

const short = (n: number) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n));

/**
 * Where the Filters panel sits: docked beside the list while the list keeps
 * enough room, otherwise over its right edge (with no dimming, so the
 * results stay in view). Its width is remembered per device.
 */
export function useFiltersLayout() {
  const [width, setWidth] = useFiltersWidth();
  const w = clampWidth(width, FILTERS);
  const docked = inspectorDocks(useWindowWidth(), useSidebarSpace(), w);
  return { width: w, setWidth, docked };
}

/**
 * The Filters panel: a side panel in the inspector's place. Filters apply
 * as they are clicked, so the list beside it shows the results live.
 */
export function FiltersPanel({
  tokens,
  onChange,
  total,
  onClose,
  layout,
}: {
  tokens: string[];
  onChange: (tokens: string[]) => void;
  total: number | undefined;
  onClose: () => void;
  layout: ReturnType<typeof useFiltersLayout>;
}) {
  const [tab, setTab] = useState<TagType>('general');
  const [needle, setNeedle] = useState('');
  // The non-tag filter whose controls are open; one at a time, all folded when the panel opens.
  const [openSection, setOpenSection] = useState<string | null>(null);
  const fold = (name: string) => ({ tokens, onChange, open: openSection === name, onToggle: () => setOpenSection(openSection === name ? null : name) });
  const categories = useTagCategories().data ?? NO_CATEGORIES;

  // Esc closes it, from its own fields too. A ref, so the listener stays put
  // when the parent re-renders mid-keypress (re-adding it then would drop this Escape).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('[role="dialog"]')) return;
      closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const counts = useQueries({
    queries: TAG_TYPES.map((t) => ({
      queryKey: ['tagCount', t],
      queryFn: () => get<Paged<ListTag>>('/tags/', { query: { query: `type:${t}`, limit: 1, fields: 'names' } }).then((r) => r.total),
      staleTime: 60_000,
    })),
  });

  const q = needle.trim();
  const tagQuery = `type:${tab} sort:usages`;
  const browse = useInfiniteQuery({
    queryKey: ['tagList', tagQuery],
    enabled: !q,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => get<Paged<ListTag>>('/tags/', { query: { query: tagQuery, offset: pageParam, limit: 100, fields: TAG_FIELDS } }),
    getNextPageParam: (last) => (last.offset + last.results.length < last.total ? last.offset + last.results.length : undefined),
    staleTime: 60_000,
  });
  const found = useInfiniteTagSuggestions<ListTag>(q, { fields: TAG_FIELDS, enabled: !!q });
  const tags = q ? found : browse;
  const list: ListTag[] = useMemo(
    () => (q ? found.data?.pages.flatMap((p) => p.results) : browse.data?.pages.flatMap((p) => p.results)) ?? [],
    [q, found.data, browse.data],
  );

  // General tags grouped by custom category, in the categories' order.
  const rows = useMemo(() => {
    if (q || tab !== 'general') return list.map((t) => ({ tag: t }));
    const order = new Map(categories.map((c) => [c.name, c.order]));
    const groups = new Map<string, ListTag[]>();
    for (const t of list) {
      const k = t.category ?? 'default';
      groups.set(k, [...(groups.get(k) ?? []), t]);
    }
    const names = [...groups.keys()].sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99) || a.localeCompare(b));
    return names.flatMap((g) => [{ group: g === 'default' ? 'Other' : g }, ...groups.get(g)!.map((t) => ({ tag: t }))]);
  }, [list, q, tab, categories]);

  const tagState = (name: string) => tokenState(tokens, tagToken(name));
  const cycle = (name: string) => onChange(cycleToken(tokens, tagToken(name)));

  return (
    <aside aria-label="Filters" data-chrome="" className={cx(s.panel, !layout.docked && s.overlay)} style={{ '--filters-w': `${layout.width}px` } as CSSProperties}>
      <div className={s.head}>
        <h2 className={s.title}>Filters</h2>
        {total !== undefined && (
          <span className={s.muted}>
            {total.toLocaleString('en-US')} {total === 1 ? 'item' : 'items'}
          </span>
        )}
        <span className={s.spacer} />
        <Button variant="ghost" size="sm" onClick={() => onChange([])} disabled={tokens.length === 0}>
          Clear all
        </Button>
        <Button variant="primary" size="sm" onClick={onClose} title="Close filters (Esc)">
          Done
        </Button>
      </div>
      <div className={s.body}>
        <div className={s.tags}>
          <TextField label="Find a tag" icon={<Search size={14} aria-hidden />} placeholder="Find a tag in all types" value={needle} onChange={(e) => setNeedle(e.target.value)} />
          <div className={s.tabs} role="tablist" aria-label="Tag type">
            {TAG_TYPES.map((t, i) => (
              <button
                key={t}
                role="tab"
                aria-selected={tab === t && !q}
                className={cx(s.tab, tab === t && !q && s.tabOn)}
                style={{ color: TYPE_COLOR[t] }}
                onClick={() => {
                  setTab(t);
                  setNeedle('');
                }}
              >
                {TYPE_LABEL[t]}
                {counts[i]?.data !== undefined && <span className={s.tabCount}>{short(counts[i]!.data!)}</span>}
              </button>
            ))}
          </div>
          <div className={s.list}>
            {tags.isPending && <Spinner />}
            {rows.map((r, i) =>
              'group' in r ? (
                <div key={'g' + i} className={s.group}>
                  {r.group}
                </div>
              ) : (
                (() => {
                  const name = r.tag.names[0]!;
                  const st = tagState(name);
                  return (
                    <button key={name} type="button" className={cx(s.row, st === 'inc' && s.inc, st === 'exc' && s.exc)} onClick={() => cycle(name)} aria-label={`${name}: ${st === 'inc' ? 'included' : st === 'exc' ? 'excluded' : 'not used'}`}>
                      <span className={s.name} style={{ color: TYPE_COLOR[r.tag.type] }}>
                        {q ? <TagMatchName names={r.tag.names} matchedName={r.tag.matchedName} q={q} /> : name}
                      </span>
                      <span className={s.count}>{r.tag.usages}</span>
                      {st && (
                        <span className={s.state} style={{ color: st === 'inc' ? 'var(--ok)' : 'var(--exclude)' }}>
                          {st === 'inc' ? 'INCLUDE' : 'EXCLUDE'}
                        </span>
                      )}
                    </button>
                  );
                })()
              ),
            )}
            {!tags.isPending && rows.length === 0 && <span className={s.hint}>No tags match.</span>}
            {tags.hasNextPage && (
              <Button size="sm" className={s.more} onClick={() => tags.fetchNextPage()} disabled={tags.isFetchingNextPage}>
                Show more
              </Button>
            )}
          </div>
        </div>

        <div className={s.side}>
          <FolderSection {...fold('folder')} />
          <ShapeSection {...fold('shape')} />
          <FileTypeSection {...fold('type')} />
          <ColorSection {...fold('colour')} />
          <DateSection {...fold('date')} />
          <SourceSection {...fold('source')} />
          <UploaderSection {...fold('uploader')} />
          <MoreSection {...fold('more')} />
        </div>
      </div>
      <ResizeHandle label="Resize filters" edge="left" width={layout.width} limits={FILTERS} onChange={layout.setWidth} />
    </aside>
  );
}

const stateText = (st: FilterState) => (st === 'inc' ? 'included' : st === 'exc' ? 'excluded' : 'not used');

/** Picked folders (with their subfolders) as chips to include or exclude, plus "Not in any folder". */
function FolderSection({ tokens, onChange, ...fold }: FoldProps) {
  const folders = useFolders().data ?? [];
  const byId = new Map(folders.map((f) => [String(f.id), f]));
  const picked = listFilters(tokens, 'folder-tree');
  // Keep the order they were picked in: included first, then excluded.
  const ids = [...picked.inc, ...picked.exc];
  const pickedSet = new Set(ids.map(Number));
  const nameOf = (id: string) => byId.get(id)?.name ?? 'Deleted folder';
  const summary = summarize([...ids.map((id) => ({ label: nameOf(id), state: listState(picked, id) })), { label: UNFILED.label, state: tokenState(tokens, UNFILED.token) }]);
  const clear = () => onChange(withList(tokens, 'folder-tree', { inc: [], exc: [] }).filter((t) => t.replace(/^-/, '') !== UNFILED.token));
  return (
    <FoldSection title="Folder" summary={summary} onClear={clear} {...fold}>
      <div className={s.chips}>
        {ids.map((id) => {
          const f = byId.get(id);
          const st = listState(picked, id);
          const name = nameOf(id);
          return (
            <Chip key={id} on={st === 'inc'} exclude={st === 'exc'} className={s.iconChip} onClick={() => onChange(st === 'exc' ? removeFromList(tokens, 'folder-tree', id) : cycleList(tokens, 'folder-tree', id))} aria-label={`${name}: ${stateText(st)}`}>
              {f && <FolderGlyph folder={f} size={13} />}
              {name}
            </Chip>
          );
        })}
        <TriChip tokens={tokens} onChange={onChange} token={UNFILED.token} label={UNFILED.label} />
        <Popover
          trigger={({ open, toggle }) => (
            <Chip className={s.addChip} aria-expanded={open} onClick={toggle}>
              <Plus size={13} aria-hidden />
              Add folder
            </Chip>
          )}
        >
          {(close) => (
            <FolderPicker
              disabled={pickedSet}
              onPick={(f) => {
                onChange(cycleList(tokens, 'folder-tree', String(f.id)));
                close();
              }}
            />
          )}
        </Popover>
      </div>
    </FoldSection>
  );
}

const SHAPE_OPTIONS = [...Object.values(SHAPES), ...Object.values(SIZES)];

/** Landscape, portrait or square, and the size presets. */
function ShapeSection({ tokens, onChange, ...fold }: FoldProps) {
  const summary = summarize(SHAPE_OPTIONS.map((o) => ({ label: o.label, state: tokenState(tokens, o.token) })));
  const clear = () => onChange(tokens.filter((t) => !SHAPE_OPTIONS.some((o) => t.replace(/^-/, '') === o.token)));
  return (
    <FoldSection title="Shape and size" summary={summary} onClear={clear} {...fold}>
      <div className={s.chips}>
        {SHAPE_OPTIONS.map((o) => (
          <TriChip key={o.token} tokens={tokens} onChange={onChange} token={o.token} label={o.label} />
        ))}
      </div>
    </FoldSection>
  );
}

function FileTypeSection({ tokens, onChange, ...fold }: FoldProps) {
  const exts = extFilters(tokens);
  const summary = summarize(FILE_TYPES.map((f) => ({ label: f.label, state: fileTypeState(exts, f.exts) })));
  return (
    <FoldSection title="File type" summary={summary} onClear={() => onChange(withExtensions(tokens, { inc: [], exc: [] }))} {...fold}>
      <div className={s.chips}>
        {FILE_TYPES.map((f) => {
          const st = fileTypeState(exts, f.exts);
          return (
            <Chip key={f.label} on={st === 'inc'} exclude={st === 'exc'} onClick={() => onChange(cycleFileType(tokens, f.exts))} aria-label={`${f.label}: ${stateText(st)}`}>
              {f.label}
            </Chip>
          );
        })}
      </div>
    </FoldSection>
  );
}

/** No tags, no artist tag, has notes. */
function MoreSection({ tokens, onChange, ...fold }: FoldProps) {
  const flags = Object.values(FLAGS);
  const summary = summarize(flags.map((f) => ({ label: f.label, state: tokenState(tokens, f.token) })));
  const clear = () => onChange(tokens.filter((t) => !flags.some((f) => t.replace(/^-/, '') === f.token)));
  return (
    <FoldSection title="More" summary={summary} onClear={clear} {...fold}>
      <div className={s.chips}>
        {flags.map((f) => (
          <TriChip key={f.token} tokens={tokens} onChange={onChange} token={f.token} label={f.label} />
        ))}
      </div>
    </FoldSection>
  );
}

/** A chip for one token: not used, included, excluded. */
function TriChip({ tokens, onChange, token, label }: { tokens: string[]; onChange: (tokens: string[]) => void; token: string; label: string }) {
  const st = tokenState(tokens, token);
  return (
    <Chip on={st === 'inc'} exclude={st === 'exc'} onClick={() => onChange(cycleToken(tokens, token))} aria-label={`${label}: ${stateText(st)}`}>
      {label}
    </Chip>
  );
}

type ListUser = Pick<User, 'name' | 'avatarUrl' | 'uploadedItemCount'>;
const USERS_SHOWN = 12;

/** One chip per user, when the library has more than one and the user list may be seen. */
function UploaderSection({ tokens, onChange, ...fold }: FoldProps) {
  const can = useCan();
  const allowed = can('users:list');
  const users = useQuery({
    queryKey: ['uploaders'],
    enabled: allowed,
    queryFn: () => get<Paged<ListUser>>('/users/', { query: { query: 'sort:name', limit: 100, fields: 'name,avatarUrl,uploadedItemCount' } }).then((r) => r.results),
    staleTime: 5 * 60_000,
  }).data;
  const [all, setAll] = useState(false);
  if (!allowed || !users || users.length < 2) return null;
  const picked = listFilters(tokens, 'uploader');
  const top = new Set(
    [...users]
      .sort((a, b) => b.uploadedItemCount - a.uploadedItemCount)
      .slice(0, USERS_SHOWN)
      .map((u) => u.name),
  );
  const shown = all ? users : users.filter((u) => top.has(u.name) || listState(picked, u.name));
  const summary = summarize([...picked.inc, ...picked.exc].map((name) => ({ label: users.find((u) => u.name.toLowerCase() === name)?.name ?? name, state: listState(picked, name) })));
  return (
    <FoldSection title="Uploader" summary={summary} onClear={() => onChange(withList(tokens, 'uploader', { inc: [], exc: [] }))} {...fold}>
      <div className={s.chips}>
        {shown.map((u) => {
          const st = listState(picked, u.name);
          return (
            <Chip key={u.name} on={st === 'inc'} exclude={st === 'exc'} className={s.iconChip} onClick={() => onChange(cycleList(tokens, 'uploader', u.name))} aria-label={`${u.name}: ${stateText(st)}`}>
              <span className={s.avatar} aria-hidden>
                {u.avatarUrl ? <img src={mediaUrl(u.avatarUrl)} alt="" /> : u.name.charAt(0).toUpperCase()}
              </span>
              {u.name}
            </Chip>
          );
        })}
        {!all && shown.length < users.length && (
          <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
            Show all {users.length}
          </Button>
        )}
      </div>
    </FoldSection>
  );
}

/** Pick one date added preset, or a custom range of days. */
function DateSection({ tokens, onChange, ...fold }: FoldProps) {
  const current = dateFilter(tokens);
  const range = current && !('preset' in current) ? current : null;
  // Custom stays open with empty fields until a date is picked.
  const hasRange = !!range;
  const [custom, setCustom] = useState(hasRange);
  useEffect(() => {
    if (hasRange) setCustom(true);
  }, [hasRange]);
  const preset = current && 'preset' in current ? current.preset : null;
  const showRange = custom && !preset;
  const setRange = (from: string | null, to: string | null) => onChange(withDate(tokens, { from: from || null, to: to || null }));

  const clear = () => {
    setCustom(false);
    onChange(withDate(tokens, null));
  };
  return (
    <FoldSection title="Date added" summary={dateSummary(current)} onClear={clear} {...fold}>
      <div className={s.chips}>
        {DATE_PRESETS.map((p) => (
          <Chip
            key={p.value}
            on={preset === p.value}
            onClick={() => {
              setCustom(false);
              onChange(withDate(tokens, preset === p.value ? null : { preset: p.value }));
            }}
          >
            {p.label}
          </Chip>
        ))}
        <Chip
          on={showRange}
          onClick={() => {
            if (showRange) {
              setCustom(false);
              if (range) onChange(withDate(tokens, null));
            } else {
              setCustom(true);
              if (preset) onChange(withDate(tokens, null));
            }
          }}
        >
          Custom…
        </Chip>
      </div>
      {showRange && (
        <>
          <div className={s.dateRange}>
            <TextField label="From" type="date" fieldClassName={s.dateField} value={range?.from ?? ''} max={range?.to ?? undefined} onChange={(e) => setRange(e.target.value, range?.to ?? null)} />
            <span className={s.muted}>to</span>
            <TextField label="To" type="date" fieldClassName={s.dateField} value={range?.to ?? ''} min={range?.from ?? undefined} onChange={(e) => setRange(range?.from ?? null, e.target.value)} />
          </div>
        </>
      )}
    </FoldSection>
  );
}

/** Include or exclude swatches, pick any colour to include, and set how close a match has to be. */
function ColorSection({ tokens, onChange, ...fold }: FoldProps) {
  const colors = colorFilters(tokens);
  const current = colors.inc;
  const any = !!current || colors.exc.length > 0;
  const committedTol = current?.tolerance ?? colors.exc[0]?.tolerance ?? DEFAULT_TOLERANCE;
  const [tol, setTol] = useState(committedTol);
  useEffect(() => setTol(committedTol), [committedTol]);

  // The slider and the colour picker fire on every step while dragged:
  // commit once they settle, so the grid doesn't reload each time.
  // The slider sets the tolerance of every colour, included or excluded.
  const [pending, setPending] = useState<string | null>(null);
  useEffect(() => {
    if (pending === null && (tol === committedTol || !any)) return;
    const id = window.setTimeout(() => {
      setPending(null);
      onChange(withColorTolerance(pending ? withIncludedColor(tokens, pending, tol) : tokens, tol));
    }, 300);
    return () => window.clearTimeout(id);
  });

  const shown = pending ?? current?.hex ?? null;
  const custom = !!shown && !SWATCHES.some((w) => w.hex === shown);
  const clear = () => {
    setPending(null);
    onChange(tokens.filter((t) => !isColorToken(t)));
  };
  const summary = summarize([...(current ? [{ c: current, state: 'inc' as const }] : []), ...colors.exc.map((c) => ({ c, state: 'exc' as const }))].map(({ c, state }) => ({ label: colorName(c.hex, c.name), state })));
  return (
    <FoldSection title="Colour" summary={summary} onClear={clear} {...fold}>
      <div className={s.swatches}>
        {SWATCHES.map((w) => {
          const st = colorState(colors, w.hex);
          return (
            <button
              key={w.hex}
              type="button"
              className={cx(s.swatch, st === 'inc' && s.swatchOn, st === 'exc' && s.swatchExc)}
              style={{ background: w.hex }}
              aria-label={`${w.label}: ${st === 'inc' ? 'included' : st === 'exc' ? 'excluded' : 'not used'}`}
              title={w.label}
              onClick={() => onChange(cycleColor(tokens, w.hex, tol))}
            />
          );
        })}
      </div>
      <div className={s.colorRow}>
        <label className={cx(s.customColor, custom && s.customOn)} title="Pick any colour to include">
          <span className={s.customSwatch} style={{ background: custom ? shown! : undefined }} aria-hidden>
            {!custom && <Pipette size={13} aria-hidden />}
          </span>
          {custom ? shown : 'Any colour'}
          <input type="color" className={s.colorInput} value={shown ?? '#3b6fe0'} onChange={(e) => setPending(e.target.value)} aria-label="Pick any colour to include" />
        </label>
      </div>
      <label className={s.tolerance}>
        Tolerance
        <input type="range" min={5} max={60} step={1} value={tol} disabled={!shown && !any} onChange={(e) => setTol(Number(e.target.value))} aria-valuetext={`${tol}, ${tol < 12 ? 'close' : tol < 30 ? 'similar' : 'loose'}`} />
        <span className={s.tolValue}>{tol}</span>
      </label>
    </FoldSection>
  );
}

/** A swatch's name ("Red"), a typed colour name, or the hex code. */
function colorName(hex: string, name: string | null): string {
  const label = SWATCHES.find((w) => w.hex === hex)?.label ?? name ?? hex;
  return label.charAt(0).toUpperCase() + label.slice(1);
}
