import { Download, FolderTree, Loader2, PanelRight, Search, SlidersHorizontal, Timer, Upload } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useCan } from '@/api/queries';
import type { Folder } from '@/api/types';
import { Inspector } from '@/features/inspector/Inspector';
import { useInspector } from '@/features/inspector/useInspector';
import { Button, buttonClass, cx, EmptyState, ErrorBox, IconButton, MenuItem, Switch, TextField } from '@/components/ui';
import { toast } from '@/components/ui/Toast';
import { PageHeader } from '@/components/ui/PageHeader';
import { Tooltip } from '@/components/ui/Tooltip';
import { useIsLandscape, useIsPhone, useIsTouch } from '@/lib/device';
import { useScrollLock } from '@/lib/scrollLock';
import { useBackCloses } from '@/lib/backCloses';
import { useZipDownload } from '@/features/downloads/useZipDownload';
import { practiceHref, type Source } from '@/features/practice/source';
import { FilterChips } from '@/features/search/FilterChips';
import { FiltersPanel, useFiltersLayout } from '@/features/search/FiltersPanel';
import { addPending, settlePending, type PendingFilters } from '@/features/search/pendingFilters';
import { isColorToken, tokenize } from '@/features/search/query';
import { boxWords, filterTokens, sameWords, textWords, withText } from '@/features/search/text';
import { SectionHeader } from '@/features/folders/InFolderSection';
import { plural } from '@/lib/format';
import { useAccountPref } from '@/lib/accountPrefs';
import { panelsHidden, usePanelsHidden } from '@/lib/panels';
import { focusTagInput } from '@/features/item/ItemDetails';
import { copyImageWithToast } from '@/features/share/actions';
import { canCopy } from '@/features/share/share';
import { usePrefLayout, usePrefListColumns, usePrefPhoneColumns, usePrefSize, usePrefSort } from '@/lib/prefs';
import { ItemGrid } from './ItemGrid';
import { phoneColumns } from './layout';
import { ListPhoneBar } from './ListPhoneBar';
import { SelectionActions, SelectionTop } from './SelectionBars';
import { LayoutSwitch, ViewMenu } from './ViewMenu';
import { sortChange, startSort } from './sort';
import { confirmDeleteForever, deleteForever, moveToTrash } from './trash';
import type { ListContext } from './listContext';
import { listKey, useSelection } from './useSelection';
import { LoadingTiles } from './LoadingTiles';
import s from './ItemListPage.module.css';
import { useItemSearch, type ListItem } from './useItemSearch';
import { matches, useShortcutContext, withKey } from '@/lib/shortcuts';

/** Sort fields; the View menu adds the direction (see sort.ts). */
export const SORTS = [
  { value: '', label: 'Date added' },
  { value: 'sort:name', label: 'Name' },
  { value: 'sort:extension', label: 'Type' },
  { value: 'sort:edit-date', label: 'Last edited' },
  { value: 'sort:area', label: 'Image size' },
  { value: 'sort:file-size', label: 'File size' },
  { value: 'sort:random', label: 'Random' },
];

const COLOR_SORT = { value: 'sort:color', label: 'Closest colour' };
const RELEVANCE_SORT = { value: 'sort:relevance', label: 'Best match' };
/** How long typing pauses before the text search runs. */
const TEXT_DEBOUNCE_MS = 300;
/** The toolbar's content width (px) at which Upload drops its word (see the CSS) and the layout switch moves into View options. */
const TIGHT_TOOLBAR = 720;

export interface ItemListPageProps {
  title: string;
  /** Always part of the query, e.g. `special:inbox` or `folder:3`. */
  baseQuery?: string;
  /** Extra sort options (e.g. manual folder order). */
  sorts?: { value: string; label: string }[];
  /** The list's own sort (a folder's, Trash's); without it the list starts with the user's default sort. */
  ownSort?: string;
  /**
   * Sort changes last for this visit only (`?sort=`), e.g. a smart folder,
   * whose sort is saved with "Update smart folder". Otherwise lists without
   * their own sort save the picked sort as the user's default.
   */
  visitSort?: boolean;
  description?: string | null;
  headExtra?: ReactNode;
  emptyText?: string;
  context?: ListContext;
  /** Shown above the title, e.g. an artist's header. */
  hero?: ReactNode;
  /** Name of this list on the item page's back link (defaults to the title). */
  backLabel?: string;
  /**
   * A smart folder's saved filters: shown as chips the user can change, with
   * a button to save the changes back (when `onUpdate` is given).
   */
  saved?: { tokens: string[]; onUpdate?: (tokens: string[], sort: string) => Promise<unknown> };
  /** Shown above the items, which then get an "Items" header (a folder's "In this folder" strip). */
  above?: ReactNode;
  /** The header's count line for `total` items, e.g. a folder's "20 items · 2 boards". */
  countLabel?: (total: number) => string;
  /** A regular folder: the "Include subfolders" toggle (shown even without subfolders). */
  subfolders?: { on: boolean; onChange: (on: boolean) => void; count?: number };
  /** The folder (regular or smart) this list shows, for the inspector. */
  folder?: Folder;
}

export function ItemListPage({ title, baseQuery = '', sorts = SORTS, ownSort, visitSort = false, description, headExtra, emptyText, context = { kind: 'library' }, hero, backLabel, saved, subfolders, folder, above, countLabel }: ItemListPageProps) {
  useShortcutContext('itemList');
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const savedQ = saved?.tokens.join(' ') ?? '';
  // On a smart folder, no ?q= means "the saved filters"; an empty ?q= means none.
  const q = params.get('q') ?? savedQ;
  const [prefSort, setPrefSort] = usePrefSort();
  const [kind, setKind] = usePrefLayout();
  const [size, setSize] = usePrefSize();
  const phone = useIsPhone();
  const touch = useIsTouch();
  const landscape = useIsLandscape();
  const [columns, setColumns] = usePrefPhoneColumns();
  const across = phone ? phoneColumns(columns, landscape) : undefined;
  /** The item shown large over the list. */
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [listColumns, setListColumns] = usePrefListColumns();
  // The List layout's header sits under the sticky toolbar, whose height can wrap.
  const toolbar = useRef<HTMLElement>(null);
  const [toolbarH, setToolbarH] = useState(0);
  // Below this width the layout switch moves into View options, as Upload drops its word.
  const [toolbarTight, setToolbarTight] = useState(false);
  useLayoutEffect(() => {
    const el = toolbar.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setToolbarH(el.offsetHeight);
      const cs = getComputedStyle(el);
      setToolbarTight(el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) <= TIGHT_TOOLBAR);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [phone]);
  const can = useCan();
  const [draft, setDraft] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const allTokens = useMemo(() => tokenize(q), [q]);
  // Text search lives in the box; the other tokens show as chips.
  const urlTokens = useMemo(() => filterTokens(allTokens), [allTokens]);
  // Filter changes show at once, before the address catches up (see pendingFilters).
  const [pendingTokens, setPendingTokens] = useState<PendingFilters | null>(null);
  const pending = pendingTokens?.path === location.pathname ? pendingTokens : null;
  const tokens = pending?.tokens ?? urlTokens;
  useEffect(() => setPendingTokens((p) => settlePending(p, q)), [q]);
  const words = useMemo(() => textWords(allTokens), [allTokens]);
  // A smart folder's saved words are rules: chips under the title, not text
  // in the box. The box holds only what is typed on this visit.
  const savedWords = useMemo(() => (saved ? textWords(tokenize(savedQ)) : []), [saved, savedQ]);
  const ruleWords = useMemo(() => words.filter((w) => savedWords.some((x) => x.toLowerCase() === w.toLowerCase())), [words, savedWords]);
  const typedWords = useMemo(() => words.filter((w) => !ruleWords.includes(w)), [words, ruleWords]);

  // Text search puts the best matches first, and a colour filter sorts by
  // closeness, unless another sort is picked; either sort without its
  // filter would be an error.
  const hasColor = tokens.some((t) => !t.startsWith('-') && isColorToken(t));
  const hasText = words.length > 0;
  const autoSort = hasText ? RELEVANCE_SORT.value : hasColor ? COLOR_SORT.value : '';
  // Lists without their own sort start with (and save) the user's default.
  const follows = ownSort === undefined && !visitSort;
  const defaultSort = startSort({ param: null, own: ownSort, userDefault: prefSort, autoSort });
  const sort = params.get('sort') ?? defaultSort;
  const effectiveSort =
    (sort === COLOR_SORT.value && !hasColor) || (sort === RELEVANCE_SORT.value && !hasText) ? defaultSort || autoSort : sort || autoSort;
  const sortOptions = [...(hasText ? [RELEVANCE_SORT] : []), ...(hasColor ? [COLOR_SORT] : []), ...sorts].filter(
    (o, i, all) => all.findIndex((x) => x.value === o.value) === i,
  );
  const query = [baseQuery, q, effectiveSort].filter(Boolean).join(' ');
  const search = useItemSearch(query, { details: kind === 'list' });
  const items = useMemo(() => search.data?.pages.flatMap((p) => p.results) ?? [], [search.data]);
  const total = search.data?.pages[0]?.total;
  const order = useMemo(() => items.map((p) => p.id), [items]);
  const selection = useSelection(order, listKey(location.pathname, query));
  const zip = useZipDownload();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const inspector = useInspector();
  const filtersLayout = useFiltersLayout();
  // Filters take the inspector's place while open; Tab (hide panels) hides them too.
  const hiddenPanels = usePanelsHidden();
  const showFilters = filtersOpen && !hiddenPanels;
  const showInspectorInstead = () => {
    setFiltersOpen(false);
    if (!inspector.shown) inspector.toggle();
  };
  const showInspector = inspector.visible && !showFilters;
  // On a phone both cover the screen: the page behind stays put, and Back closes them.
  const covered = phone && (showFilters || showInspector);
  useScrollLock(covered);
  // On a touch tablet they lie over the page's edge, and Back closes them too.
  const over = touch && (showFilters || (showInspector && !inspector.docked));
  useBackCloses(covered || over, () => (showFilters ? setFiltersOpen(false) : inspector.close()));
  const [, setTagsOpen] = useAccountPref<boolean>('pref.section.tags', true);
  const linkState = useMemo(() => ({ from: { title: backLabel ?? title, path: location.pathname + location.search } }), [backLabel, title, location.pathname, location.search]);
  const href = useCallback((p: ListItem) => `/item/${p.id}?${new URLSearchParams({ q: query })}`, [query]);
  const openItem = useCallback((p: ListItem) => navigate(href(p), { state: linkState }), [navigate, href, linkState]);
  const byId = useMemo(() => new Map(items.map((p) => [p.id, p])), [items]);
  const selectedItems = useMemo(() => selection.ids.map((id) => byId.get(id)).filter((p): p is ListItem => !!p), [selection.ids, byId]);

  // On touch any selection is selection mode: taps select, and bars with its actions replace the toolbar.
  const selecting = touch && selectedItems.length > 0;
  useBackCloses(selecting, selection.clear);
  // Items that left the list (filed from the Inbox, say) leave the selection too, so the mode ends with the last one.
  const gone = touch && search.isSuccess && selectedItems.length < selection.ids.length;
  useEffect(() => {
    if (gone) selection.replace(selectedItems.map((p) => p.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gone]);

  // E adds tags to the selection: the tag field sits in the inspector, so show it and open its section.
  const addTags = () => {
    setFiltersOpen(false);
    if (!inspector.shown) inspector.toggle();
    setTagsOpen(true);
    focusTagInput();
  };

  // Ctrl+A selects everything loaded, Ctrl+C copies one selected image, Escape clears the selection, I (or the user's key) shows or hides the inspector, E adds tags,
  // Delete moves the selection to the Trash (in the Trash: deletes it for good, after asking).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]')) return;
      if (document.querySelector('[role="dialog"]')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        selection.selectAll();
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'c') {
        // Ctrl+C copies the image of the one selected item, unless text is selected.
        if (selection.ids.length !== 1 || String(window.getSelection() ?? '') !== '') return;
        const item = items.find((p) => p.id === selection.ids[0]);
        if (!item || !canCopy(item)) return;
        e.preventDefault();
        void copyImageWithToast(item);
      } else if (e.key === 'Escape') {
        // The Filters panel closes itself on Esc; an inspector lying over the list closes before the selection clears.
        if (showFilters) return;
        if (inspector.visible && !inspector.docked) inspector.close();
        else selection.clear();
      }
      else if (e.key === 'Delete' && !e.ctrlKey && !e.metaKey && !e.altKey && selection.ids.length && can('items:delete')) {
        e.preventDefault();
        const ids = selection.ids;
        if (context.kind === 'trash') {
          if (!confirmDeleteForever(ids.length)) return;
          selection.clear();
          void deleteForever(qc, ids).then((failed) => failed && toast(`${plural(failed, 'item')} could not be deleted.`, 'error'));
        } else {
          selection.clear();
          void moveToTrash(qc, ids).then((failed) => failed && toast(`${plural(failed, 'item')} could not be moved to Trash.`, 'error'));
        }
      }
      else if (matches(e, 'itemList.inspector')) {
        // With Filters open, I brings the inspector back in their place.
        if (showFilters) showInspectorInstead();
        else inspector.toggle();
      }
      else if (matches(e, 'itemList.tags') && selection.ids.length && can('items:edit:tags') && !panelsHidden()) {
        e.preventDefault();
        addTags();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // A folder as it is opens as that folder; anything filtered is a search.
  const practiceSource = (): Source => {
    const untouched = !params.has('q') && !params.has('sort');
    if (context.kind === 'folder' && !q) return { kind: 'folder', id: context.folderId, subfolders: !!context.subfolders };
    if (folder?.kind === 'smart' && untouched) return { kind: 'folder', id: folder.id, subfolders: false };
    if (!query.trim()) return { kind: 'all' };
    return { kind: 'search', query, label: q && !baseQuery ? undefined : title };
  };

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  const changeSort = (v: string) => {
    const change = sortChange(v, { follows, listDefault: defaultSort, autoSort });
    if (change.pref !== undefined) setPrefSort(change.pref);
    setParam('sort', change.param ?? '');
  };
  const writeQ = (p: URLSearchParams, all: string[]) => {
    const value = all.join(' ');
    if (saved ? value === savedQ : !value) p.delete('q');
    else p.set('q', value);
  };
  /** Set the chip filters, keeping the text search. */
  const setTokens = (next: string[]) => {
    const p = new URLSearchParams(params);
    writeQ(p, withText(next, words));
    const nextQ = p.get('q') ?? savedQ;
    setPendingTokens(addPending(pending, location.pathname, next, nextQ, q));
    setParams(p, { replace: true });
  };
  // a smart folder's saved sort; picking one there is for the visit until saved
  const savedSort = params.get('sort') ?? ownSort ?? '';
  const changed = !!saved && (q !== savedQ || savedSort !== (ownSort ?? ''));
  const [updating, setUpdating] = useState(false);
  const [updateError, setUpdateError] = useState<unknown>(null);
  const resetSaved = () => {
    const p = new URLSearchParams(params);
    p.delete('q');
    p.delete('sort');
    setParams(p, { replace: true });
    setEditing(false);
  };
  // A smart folder's rule chips are read-only until Edit rules (or Filters) is used.
  const [editing, setEditing] = useState(false);
  const editingRules = editing || showFilters || changed;
  const editRules = () => {
    setEditing(true);
    setFiltersOpen(true);
  };
  const removeWord = (word: string) => {
    const p = new URLSearchParams(params);
    writeQ(p, withText(tokens, words.filter((w) => w !== word)));
    setParams(p, { replace: true });
  };

  // Everything typed in the box is plain text, searched while typing after a pause.
  const draftText = boxWords(draft).join(' ');
  const latest = useRef({ params, typedWords, ruleWords, writeQ });
  latest.current = { params, typedWords, ruleWords, writeQ };
  useEffect(() => {
    const draftWords = draftText ? draftText.split(' ') : [];
    if (sameWords(draftWords, latest.current.typedWords)) return;
    const t = setTimeout(() => {
      const { params: cur, writeQ: write, ruleWords: rules } = latest.current;
      const p = new URLSearchParams(cur);
      write(p, withText(filterTokens(tokenize(cur.get('q') ?? savedQ)), [...rules, ...draftWords]));
      setParams(p, { replace: true });
    }, TEXT_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [draftText, savedQ, setParams]);
  // The box follows the URL's text when it changes elsewhere (back, Reset, a smart folder).
  useEffect(() => {
    setDraft((d) => (sameWords(boxWords(d), typedWords) ? d : typedWords.join(' ')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typedWords.join(' ')]);

  // Enter runs the text search at once.
  const submitSearch = () => {
    const next = new URLSearchParams(params);
    writeQ(next, withText(tokens, [...ruleWords, ...boxWords(draft)]));
    setParams(next);
  };

  const countText = total === undefined ? undefined : countLabel ? countLabel(total) : `${total.toLocaleString('en-US')} ${total === 1 ? 'item' : 'items'}`;
  const canPractice = !!total && context.kind !== 'trash' && can('practice:use');
  const startPractice = () => navigate(practiceHref(practiceSource()));
  const downloadZip = () => zip.download({ query, name: title });
  const viewMenu = (
    <ViewMenu
      layoutInMenu={phone || toolbarTight}
      kind={kind}
      onKindChange={setKind}
      size={size}
      onSizeChange={setSize}
      sort={effectiveSort}
      sortOptions={sortOptions}
      onSortChange={changeSort}
      inspector={{ shown: showInspector, toggle: showFilters ? showInspectorInstead : inspector.toggle }}
      phone={
        phone
          ? {
              columns,
              onColumnsChange: setColumns,
              more: (close) => (
                <>
                  {subfolders && (
                    <label className={s.menuRow}>
                      Include subfolders
                      <Switch checked={subfolders.on} onChange={subfolders.onChange} />
                    </label>
                  )}
                  {canPractice && (
                    <MenuItem className={s.menuAction} onClick={startPractice}>
                      <Timer size={16} aria-hidden /> Start drawing practice…
                    </MenuItem>
                  )}
                  {!!total && (
                    <MenuItem
                      className={s.menuAction}
                      disabled={zip.busy}
                      onClick={() => {
                        close();
                        downloadZip();
                      }}
                    >
                      <Download size={16} aria-hidden /> {zip.busy ? 'Preparing zip…' : touch ? 'Save to device (zip)' : 'Download as zip'}
                    </MenuItem>
                  )}
                </>
              ),
            }
          : undefined
      }
    />
  );
  const chips = !saved && (
    <FilterChips
      tokens={tokens}
      text={allTokens.filter((t) => !urlTokens.includes(t))}
      // the closed search field doesn't show what it searches for
      textChips={phone && !searchOpen ? typedWords : undefined}
      onRemoveText={removeWord}
      sort={params.get('sort') ?? ''}
      onChange={setTokens}
      saveLabel={total ? undefined : null}
      saveInto={context.kind === 'folder' && baseQuery ? { token: baseQuery, parent: context.folderId } : undefined}
    />
  );

  const selectionTop = <SelectionTop count={selectedItems.length} all={selectedItems.length >= items.length} onSelectAll={selection.selectAll} onCancel={selection.clear} />;

  return (
    <div className={s.split}>
    <main className={s.page} style={{ '--toolbar-h': `${toolbarH}px` } as CSSProperties}>
      {phone ? (
        <>
          {selecting ? (
            selectionTop
          ) : (
            <ListPhoneBar
              title={backLabel ?? title}
              total={total}
              search={{ open: searchOpen, setOpen: setSearchOpen, text: draft, onChange: setDraft, onSubmit: submitSearch }}
              filters={{ count: tokens.length, onOpen: () => setFiltersOpen(true) }}
              canUpload={can('items:create')}
              view={viewMenu}
            />
          )}
          {hero}
          <div className={s.phoneHead}>
            {chips}
            {headExtra}
          </div>
        </>
      ) : (
        <>
          <header ref={toolbar} className={cx(s.toolbar, selecting && s.toolbarSelecting)}>
            {selecting ? (
              selectionTop
            ) : (
              <>
                <form
                  className={s.search}
                  role="search"
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitSearch();
                  }}
                >
                  <TextField
                    label="Search"
                    icon={<Search size={15} aria-hidden />}
                    placeholder="Search names, descriptions and notes"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    autoComplete="off"
                    data-search-input
                  />
                </form>
                <Button
                  icon={<SlidersHorizontal size={15} aria-hidden />}
                  onClick={() => setFiltersOpen(!showFilters)}
                  aria-pressed={showFilters}
                  className={s.filtersButton}
                  style={tokens.length ? { borderColor: 'var(--focus)' } : undefined}
                >
                  <span className={s.filtersLabel}>Filters</span>
                  {tokens.length > 0 && <span className={s.badge}>{tokens.length}</span>}
                </Button>
                {subfolders && (
                  <Tooltip label={subfolders.on ? 'Showing items in subfolders too' : 'Include subfolders'}>
                    <IconButton label="Include subfolders" nativeTitle={false} aria-pressed={subfolders.on} onClick={() => subfolders.onChange(!subfolders.on)}>
                      <FolderTree size={15} aria-hidden />
                    </IconButton>
                  </Tooltip>
                )}
                {!toolbarTight && <LayoutSwitch kind={kind} onKindChange={setKind} />}
                {viewMenu}
                {can('items:create') && (
                  <Tooltip label={withKey('Upload', 'anywhere.upload')}>
                    <Link to="/upload" className={cx(buttonClass('primary'), s.upload)}>
                      <Upload size={15} aria-hidden /> <span className={s.uploadLabel}>Upload</span>
                    </Link>
                  </Tooltip>
                )}
                <Tooltip label={withKey(showInspector ? 'Hide inspector' : 'Show inspector', 'itemList.inspector')} align="right">
                  <IconButton label={withKey('Inspector', 'itemList.inspector')} nativeTitle={false} aria-pressed={showInspector} onClick={showFilters ? showInspectorInstead : inspector.toggle}>
                    <PanelRight size={15} aria-hidden />
                  </IconButton>
                </Tooltip>
              </>
            )}
          </header>

          {hero}
          <PageHeader
            className={s.head}
            title={title}
            meta={
              <>
                {countText !== undefined && <span className={s.count}>{countText}</span>}
                {!!total && (
                  <Tooltip label={zip.busy ? 'Preparing zip…' : `Download ${total === 1 ? 'this item' : `all ${total.toLocaleString('en-US')}`} as a zip`}>
                    <IconButton
                      label={touch ? 'Save to device (zip)' : 'Download as zip'}
                      nativeTitle={false}
                      size="sm"
                      bare
                      className={s.zip}
                      disabled={zip.busy}
                      onClick={downloadZip}
                    >
                      {zip.busy ? <Loader2 size={15} className={s.spin} aria-hidden /> : <Download size={15} aria-hidden />}
                    </IconButton>
                  </Tooltip>
                )}
                {canPractice && (
                  <Tooltip label="Start drawing practice with these items">
                    <IconButton label="Start drawing practice…" nativeTitle={false} size="sm" bare className={s.zip} onClick={startPractice}>
                      <Timer size={15} aria-hidden />
                    </IconButton>
                  </Tooltip>
                )}
              </>
            }
            actions={
              <>
                {chips}
                {headExtra}
              </>
            }
          />
        </>
      )}
      {saved && (
        <div className={s.rules}>
          <span className={s.rulesLabel}>Rules</span>
          <FilterChips
            tokens={tokens}
            text={allTokens.filter((t) => !urlTokens.includes(t))}
            textChips={phone && !searchOpen ? words : ruleWords}
            onRemoveText={removeWord}
            readOnly={!editingRules}
            sort={sort}
            onChange={setTokens}
            saveLabel={changed && total ? 'Save as new smart folder' : null}
            saveInto={folder ? { parent: folder.parent } : undefined}
          />
          {saved.onUpdate && !editingRules && (
            <Button size="sm" variant="ghost" icon={<SlidersHorizontal size={14} aria-hidden />} onClick={editRules}>
              Edit rules
            </Button>
          )}
          {changed && (
            <Button size="sm" onClick={resetSaved}>
              Reset
            </Button>
          )}
          {changed && !!total && allTokens.length > 0 && saved.onUpdate && (
            <Button
              size="sm"
              variant="primary"
              disabled={updating}
              onClick={async () => {
                setUpdating(true);
                setUpdateError(null);
                try {
                  await saved.onUpdate!(allTokens, savedSort);
                  resetSaved();
                } catch (e) {
                  setUpdateError(e);
                } finally {
                  setUpdating(false);
                }
              }}
            >
              Save rules
            </Button>
          )}
        </div>
      )}
      {/* The inspector shows the description; here only while it is hidden. */}
      {description && !showInspector && <p className={s.description}>{description}</p>}
      {!!updateError && <ErrorBox error={updateError} />}

      {above}
      <div className={s.body}>
        {above && <SectionHeader label="Items" count={total} />}
        {search.isPending ? (
          <LoadingTiles kind={kind} size={size} columns={across} />
        ) : search.isError ? (
          <ErrorBox error={search.error} />
        ) : items.length === 0 ? (
          <EmptyState title="Nothing here">{emptyText ?? (q ? 'No items match this search.' : 'No items yet.')}</EmptyState>
        ) : (
          <ItemGrid
            items={items}
            kind={kind}
            size={size}
            columns={across}
            onSizeChange={phone ? undefined : setSize}
            list={{ columns: listColumns, onColumnsChange: setListColumns, sort: effectiveSort, onSortChange: changeSort }}
            total={total}
            hasMore={!!search.hasNextPage}
            loadingMore={search.isFetchingNextPage}
            onLoadMore={() => {
              if (!search.isFetchingNextPage) search.fetchNextPage();
            }}
            href={href}
            linkState={linkState}
            selected={selection.set}
            anchor={selection.anchor}
            lightbox={lightbox}
            onLightbox={setLightbox}
            onSelectClick={(p, e) => selection.click(p.id, e)}
            onMove={selection.moveTo}
            onClearClick={selection.clear}
            scrollTo={selection.returned}
            onBoxSelect={selection.replace}
            menu={{ context, addTags, onGone: selection.clear }}
          />
        )}
      </div>
      {selecting && <SelectionActions items={selectedItems} context={context} hrefOf={href} onOpen={openItem} onView={(p) => setLightbox(p.id)} onTags={addTags} onGone={selection.clear} />}
    </main>
    {showFilters && <FiltersPanel tokens={tokens} onChange={setTokens} total={total} onClose={() => setFiltersOpen(false)} layout={filtersLayout} />}
    {showInspector && (
      <Inspector
        title={title}
        query={query}
        total={total}
        context={context}
        description={description}
        folder={folder}
        subfolderCount={subfolders?.count}
        subfoldersIncluded={subfolders?.on}
        selected={selectedItems}
        onOpen={openItem}
        onClear={selection.clear}
        state={inspector}
      />
    )}
    </div>
  );
}
