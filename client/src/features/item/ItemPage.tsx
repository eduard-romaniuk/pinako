import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, ChevronLeft, Maximize, MessageSquarePlus, MessageSquareText, PanelRight } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { get } from '@/api/client';
import { useCan } from '@/api/queries';
import { cx, ErrorBox, IconButton, MissingState, Segmented, Spinner } from '@/components/ui';
import { Tooltip } from '@/components/ui/Tooltip';
import { mediaUrl } from '@/lib/media';
import { usePanelsHidden } from '@/lib/panels';
import { itemKey, useItem } from './api';
import { ItemActions } from './ItemActions';
import { focusTagInput } from './ItemDetails';
import { ItemInspector } from '@/features/inspector/Inspector';
import { InspectorPanel } from '@/features/inspector/InspectorPanel';
import { useInspector } from '@/features/inspector/useInspector';
import { useIsPhone } from '@/lib/device';
import { MenuButton } from '@/components/ui/PhoneBar';
import { useItemNav } from './useItemNav';
import { Viewer, type ViewerHandle } from './Viewer';
import { ZoomControl } from './ZoomControl';
import { FITS, type FitMode } from './zoom';
import type { MenuItem } from '@/components/ui/ContextMenu';
import { NotesLayer } from '@/features/notes/NotesLayer';
import { NotesContext, useNotes } from '@/features/notes/useNotes';
import notesCss from '@/features/notes/Notes.module.css';
import { useViewTransform } from '@/features/viewer-tools/useViewTransform';
import { ViewToolbar } from '@/features/viewer-tools/ViewToolbar';
import { copyImageWithToast } from '@/features/share/actions';
import { useItemMenu } from '@/features/share/ItemMenu';
import { NoPreview } from '@/features/items/NoPreview';
import { canCopy, setDragOut } from '@/features/share/share';
import { useAccountPref } from '@/lib/accountPrefs';
import { usePrefFit, usePrefWheel } from '@/lib/prefs';
import type { Item } from '@/api/types';
import { listKey, rememberViewed } from '@/features/items/useSelection';
import s from './ItemPage.module.css';
import { matches, menuKey, useShortcutContext, withKey } from '@/lib/shortcuts';

interface FromState {
  from?: { title: string; path: string };
}

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

export function ItemPage() {
  useShortcutContext('item');
  const id = Number(useParams().id);
  const [params] = useSearchParams();
  const q = params.get('q');
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const can = useCan();
  const canEdit = can('items:edit:tags');

  const from = (location.state as FromState | null)?.from;
  const listPath = from?.path ?? (q !== null ? `/?${new URLSearchParams({ q })}` : '/');
  const listTitle = from?.title ?? 'All items';

  const nav = useItemNav(id, q);
  const [storedFit, setStoredFit] = usePrefFit();
  const fit: FitMode = FITS.some((f) => f.value === storedFit) ? storedFit : 'width';
  const [wheel] = usePrefWheel();
  const [zoom, setZoom] = useState({ scale: 1, zoomed: false });
  const onScaleChange = useCallback((scale: number, zoomed: boolean) => setZoom({ scale, zoomed }), []);
  // Picking a fit mode, even the current one, leaves the zoom.
  const setFit = (f: FitMode) => {
    setStoredFit(f);
    viewer.current?.fit();
  };
  const panelsHidden = usePanelsHidden();
  const inspector = useInspector();
  // On a phone the details sit under the image instead.
  const phone = useIsPhone();
  const detailsShown = phone ? !panelsHidden : inspector.visible;
  const item = useItem(id);
  const viewer = useRef<ViewerHandle>(null);
  // The view tools reset on each item.
  const view = useViewTransform(id);
  const [, setTagsOpen] = useAccountPref<boolean>('pref.section.tags', true);

  // The list selects the item left open here when you go back to it.
  useEffect(() => {
    if (from && q !== null) rememberViewed(listKey(from.path.split('?')[0]!, q), id);
  }, [from, q, id]);

  const go = (target: number | null) => {
    if (target === null) return;
    // Replace, so Back returns to the list rather than walking every item.
    navigate(`/item/${target}${q !== null ? `?${new URLSearchParams({ q })}` : ''}`, { replace: true, state: location.state });
  };
  const back = () => {
    if (from && location.key !== 'default') navigate(-1);
    else navigate(listPath);
  };

  // Load the neighbours' images ahead of time.
  useEffect(() => {
    for (const n of [nav.next, nav.prev]) {
      if (n === null) continue;
      qc.prefetchQuery({ queryKey: itemKey(n), queryFn: () => get<Item>(`/item/${n}`) }).then(() => {
        const p = qc.getQueryData<Item>(itemKey(n));
        if (p?.previewUrl) new Image().src = mediaUrl(p.previewUrl);
      });
    }
  }, [nav.next, nav.prev, qc]);

  const data = item.data;
  const notes = useNotes(data, view.transform);

  const itemMenu = useItemMenu();

  // Ctrl+C copies the image, unless text is selected or a field has focus.
  useEffect(() => {
    const onCopyKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'c') return;
      if (!data || typing(e.target) || String(window.getSelection() ?? '') !== '' || !canCopy(data)) return;
      e.preventDefault();
      copyImageWithToast(data);
    };
    window.addEventListener('keydown', onCopyKey);
    return () => window.removeEventListener('keydown', onCopyKey);
  }, [data]);

  // Ctrl + = / − zoom, Ctrl + 0 fits, Ctrl + 1 shows the actual size.
  useEffect(() => {
    const onZoomKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || typing(e.target)) return;
      const v = viewer.current;
      if (!v) return;
      if (e.key === '=' || e.key === '+' || e.code === 'NumpadAdd') v.zoomStep(1);
      else if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') v.zoomStep(-1);
      else if (e.key === '0' || e.code === 'Numpad0') v.fit();
      else if (e.key === '1' || e.code === 'Numpad1') v.zoomTo(1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onZoomKey);
    return () => window.removeEventListener('keydown', onZoomKey);
  }, []);

  // E: the tag field sits in the inspector; show it and open its section first.
  const addTags = () => {
    if (!phone && !inspector.shown) inspector.toggle();
    setTagsOpen(true);
    focusTagInput();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      if (matches(e, 'item.fullscreen')) viewer.current?.toggleFullscreen();
      else if (matches(e, 'item.inspector') && !phone) inspector.toggle();
      else if (matches(e, 'item.tags') && canEdit && data && !panelsHidden) {
        e.preventDefault();
        addTags();
      } else if (e.ctrlKey || e.metaKey || e.altKey) return;
      else if (e.key === 'ArrowLeft') go(nav.prev);
      else if (e.key === 'ArrowRight') go(nav.next);
      else if (e.key === 'Escape' && notes?.escape()) {
        // Leaving a note comes before leaving the page.
      } else if (e.key === 'Escape' && inspector.visible && !inspector.docked && !phone) {
        // So does closing an inspector that lies over the image.
        inspector.close();
      } else if (e.key === 'Escape' && !document.fullscreenElement) back();
      else return;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const fitSwitch = <Segmented label="Image fit" options={FITS} value={zoom.zoomed ? null : fit} onChange={setFit} />;
  const position = nav.position && nav.total ? `${nav.position.toLocaleString()} of ${nav.total.toLocaleString()}` : null;

  return (
    <main className={cx(s.page, !(detailsShown && item.data) && s.pageFull)}>
      <div className={s.column}>
        <header className={s.head}>
          <MenuButton />
          <Link
            to={listPath}
            className={s.back}
            onClick={(e) => {
              e.preventDefault();
              back();
            }}
          >
            <ChevronLeft size={15} aria-hidden />
            <span className={s.backTitle}>{listTitle}</span>
          </Link>
          <span className={s.title}>
            Item #{id}
            {position && <span className={s.position}> · {position}</span>}
          </span>
          <div className={s.arrows}>
            <IconButton label="Previous item (←)" disabled={nav.prev === null} onClick={() => go(nav.prev)}>
              <ArrowLeft size={15} aria-hidden />
            </IconButton>
            <IconButton label="Next item (→)" disabled={nav.next === null} onClick={() => go(nav.next)}>
              <ArrowRight size={15} aria-hidden />
            </IconButton>
          </div>
          {/* No viewer tools without an item. */}
          {!item.isError && (
            <>
              <span className={s.spacer} />
              <span className={s.fitInline}>{fitSwitch}</span>
              <ZoomControl
                scale={zoom.scale}
                zoomed={zoom.zoomed}
                onZoom={(z) => viewer.current?.zoomTo(z)}
                onStep={(dir) => viewer.current?.zoomStep(dir)}
                onFit={() => viewer.current?.fit()}
              />
              <ViewToolbar tools={view} folded={!phone && fitSwitch} />
              {notes && notes.notes.length > 0 && (
                <Tooltip label={withKey(notes.shown ? 'Hide notes' : 'Show notes', 'item.notes')}>
                  <IconButton
                    label={withKey(notes.shown ? 'Hide notes' : 'Show notes', 'item.notes')}
                    nativeTitle={false}
                    aria-pressed={notes.shown}
                    className={s.notesToggle}
                    onClick={() => notes.setShown(!notes.shown)}
                  >
                    <MessageSquareText size={15} aria-hidden />
                    <span>{notes.notes.length}</span>
                  </IconButton>
                </Tooltip>
              )}
              <Tooltip label={withKey('Fullscreen', 'item.fullscreen')}>
                <IconButton label={withKey('Fullscreen', 'item.fullscreen')} nativeTitle={false} onClick={() => viewer.current?.toggleFullscreen()}>
                  <Maximize size={15} aria-hidden />
                </IconButton>
              </Tooltip>
              {/* With the panels hidden (Tab), the inspector's actions move up here. */}
              {data && panelsHidden && <ItemActions item={data} canEdit={canEdit} onDeleted={() => navigate(listPath, { replace: true })} />}
              {!phone && !panelsHidden && (
                <Tooltip label={withKey(inspector.shown ? 'Hide inspector' : 'Show inspector', 'item.inspector')} align="right">
                  <IconButton label={withKey('Inspector', 'item.inspector')} nativeTitle={false} aria-pressed={inspector.shown} onClick={inspector.toggle}>
                    <PanelRight size={15} aria-hidden />
                  </IconButton>
                </Tooltip>
              )}
            </>
          )}
        </header>

        {item.isPending ? (
          <div className={s.center}>
            <Spinner />
          </div>
        ) : item.isError ? (
          <div className={s.center}>
            {item.error instanceof Error && 'status' in item.error && item.error.status === 404 ? (
              <MissingState title="This item doesn’t exist">It may have been deleted for good.</MissingState>
            ) : (
              <ErrorBox error={item.error} />
            )}
          </div>
        ) : (
          <section aria-label="Image" className={s.main}>
            {item.data.previewUrl ? (
              <Viewer
                ref={viewer}
                src={mediaUrl(item.data.previewUrl)}
                width={item.data.canvasWidth}
                height={item.data.canvasHeight}
                // The fit modes are for larger screens: a phone starts with all of it.
                fit={phone ? 'full' : fit}
                wheel={wheel}
                onNavigate={(dir) => go(dir > 0 ? nav.next : nav.prev)}
                canPrev={nav.prev !== null}
                canNext={nav.next !== null}
                onScaleChange={onScaleChange}
                alt={`Item ${id}`}
                onDragOut={(e) => {
                  setDragOut(e.dataTransfer, item.data!);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                // Fullscreen shows only the image, so it keeps the browser's menu there.
                onContextMenu={(e) => {
                  if (document.fullscreenElement) return;
                  const extra: MenuItem[] = notes?.canEdit
                    ? [
                        {
                          label: 'Add note',
                          icon: <MessageSquarePlus size={15} aria-hidden />,
                          shortcut: menuKey('item.addNote'),
                          disabled: notes.paused,
                          hint: 'Reset the view to edit notes',
                          onSelect: notes.startAdd,
                        },
                      ]
                    : [];
                  itemMenu.menu(e, {
                    item: item.data!,
                    extra,
                    page: true,
                    addTags: canEdit && !panelsHidden ? addTags : undefined,
                    onDeleted: () => navigate(listPath, { replace: true }),
                  });
                }}
                transform={view.transform}
                overlay={notes && <NotesLayer ctl={notes} transform={view.transform} onReveal={(el) => viewer.current?.reveal(el)} />}
                hud={notes?.drawing && <div className={notesCss.hint}>Drag on the image to place the note · Esc cancels</div>}
              />
            ) : (
              <NoPreview mimeType={item.data.mimeType} full />
            )}
          </section>
        )}
      </div>
      {/* The inspector runs the full height, as on the list. */}
      {item.data &&
        detailsShown &&
        (() => {
          // The Notes section talks to the notes over the image.
          const details = (
            <NotesContext.Provider value={notes}>
              <ItemInspector item={item.data} page onDeleted={() => navigate(listPath, { replace: true })} />
            </NotesContext.Provider>
          );
          return phone ? (
            <aside aria-label="Inspector" className={s.details}>
              {details}
            </aside>
          ) : (
            <InspectorPanel state={inspector}>{details}</InspectorPanel>
          );
        })()}
      {itemMenu.element}
    </main>
  );
}
