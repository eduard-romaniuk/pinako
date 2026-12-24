import { useQueryClient } from '@tanstack/react-query';
import { Check, ChevronLeft, ChevronRight, Download, FolderInput, FolderPlus, FolderTree, Pencil, Shapes, Tag, Timer, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router';
import { del, put } from '@/api/client';
import { qk, useCan, useFolders } from '@/api/queries';
import type { Folder } from '@/api/types';
import { cx, MenuSeparator } from '@/components/ui';
import { ColorPicker } from '@/components/ui/ColorPicker';
import { Backdrop, onBackdrop } from '@/components/ui/Backdrop';
import { useMenuPlacement } from '@/components/ui/ContextMenu';
import { Sheet, useSheets, type SheetHeader } from '@/components/ui/Sheet';
import { folderZipSource } from '@/features/downloads/zip';
import { useZipDownload } from '@/features/downloads/useZipDownload';
import { practiceHref } from '@/features/practice/source';
import { useBackCloses } from '@/lib/backCloses';
import { useIsTouch } from '@/lib/device';
import { plural } from '@/lib/format';
import { usePrefIncludeSubfolders } from '@/lib/prefs';
import { placeFolder, subtreeIds } from '@/shell/folderTree';
import { openAutoTags } from './autoTags';
import { ColorDots, IconPicker } from './FolderLookPickers';
import { FolderPicker } from './FolderPicker';
import s from './FolderMenu.module.css';

// size of the icon submenu, for placing it on screen
const ICON_MENU_W = 278;
const ICON_MENU_H = 300;

/** What a folder's menu can do; shared by the sidebar and the subfolder cards. */
export interface FolderMenuActions {
  canEdit: boolean;
  canDelete: boolean;
  canCreate: boolean;
  canDownload: boolean;
  /** Can set the tags items filed into a folder get. */
  canAutoTag: boolean;
  rename: (folder: Folder, name: string) => void;
  /** Change the folder's icon or colour; null resets to the default. */
  setLook: (folder: Folder, look: { icon?: string | null; color?: string | null }) => void;
  move: (folder: Folder, parent: number | null, index?: number) => void;
  remove: (folder: Folder) => void;
  addSubfolder: (folder: Folder) => void;
  download: (folder: Folder) => void;
  canPractice: boolean;
  /** Open the Practice page with the folder's images. */
  practice: (folder: Folder) => void;
  subtree: (folder: Folder) => ReadonlySet<number>;
  /** Folder views also show the items in their subfolders. */
  subfolders: boolean;
  setSubfolders: (on: boolean) => void;
}

// "New subfolder" opens the name field in the sidebar's tree, wherever it was picked.
const newSubfolderListeners = new Set<(id: number) => void>();

/** Ask the sidebar to show a new-subfolder field under this folder. */
export function requestNewSubfolder(id: number) {
  newSubfolderListeners.forEach((l) => l(id));
}

export function useNewSubfolderRequests(onRequest: (id: number) => void) {
  const ref = useRef(onRequest);
  ref.current = onRequest;
  useEffect(() => {
    const l = (id: number) => ref.current(id);
    newSubfolderListeners.add(l);
    return () => {
      newSubfolderListeners.delete(l);
    };
  }, []);
}

/** What else deleting folder `id` takes with it (`gone`: it and everything below), for the confirm text. */
export function deleteExtra(folders: readonly Folder[], gone: ReadonlySet<number>, id: number): string {
  const below = folders.filter((f) => f.id !== id && gone.has(f.id));
  const sub = below.filter((f) => f.kind === 'folder').length;
  const smart = below.length - sub;
  const parts = [sub && (sub === 1 ? 'its subfolder' : `its ${sub} subfolders`), smart && (smart === 1 ? 'the smart folder inside' : `the ${smart} smart folders inside`)].filter(Boolean);
  const also = parts.length ? ` This also deletes ${parts.join(' and ')}.` : '';
  const kept = folders.find((f) => f.id === id)?.kind === 'smart' ? ' The items stay in your library.' : ' Items and boards filed there stay in your library.';
  return also + kept;
}

/** The folder menu's actions. Errors go to onError; onMoved runs after a move. */
export function useFolderMenuActions({ onError, onMoved }: { onError: (e: unknown) => void; onMoved?: (parent: number | null) => void }): FolderMenuActions {
  const qc = useQueryClient();
  const can = useCan();
  const nav = useNavigate();
  const loc = useLocation();
  const zip = useZipDownload();
  const [subfolders, setSubfolders] = usePrefIncludeSubfolders();
  const folders = useFolders().data ?? [];

  const run = async (work: () => Promise<unknown>) => {
    try {
      await work();
    } catch (e) {
      onError(e);
    } finally {
      await qc.invalidateQueries({ queryKey: qk.folders });
      // Item pages list the folders an item is in, by name.
      qc.invalidateQueries({ queryKey: ['item'] });
    }
  };

  return {
    canEdit: can('folders:edit'),
    canDelete: can('folders:delete'),
    canCreate: can('folders:create'),
    canDownload: can('items:view') && can('items:list'),
    canAutoTag: can('folders:edit:auto-tags'),
    subtree: (f) => subtreeIds(folders, f.id),
    rename: (f, name) => run(() => put(`/folder/${f.id}`, { body: { version: f.version, name } })),
    setLook: (f, look) => {
      // show the new look at once; the refresh brings the real one
      qc.setQueryData<Folder[]>(qk.folders, (prev) => prev?.map((x) => (x.id === f.id ? { ...x, ...look } : x)));
      run(() => put(`/folder/${f.id}`, { body: { version: f.version, ...look } }));
    },
    move: (folder, parent, index) =>
      run(async () => {
        for (const p of placeFolder(folders, folder.id, parent, index)) {
          const body: Record<string, unknown> = { version: p.folder.version, position: p.position };
          if (p.parent !== undefined) body.parent = p.parent;
          await put(`/folder/${p.folder.id}`, { body });
        }
        // new parents' auto-tags may have tagged the items inside
        qc.invalidateQueries({ queryKey: ['items'] });
        onMoved?.(parent);
      }),
    remove: (f) => {
      const gone = subtreeIds(folders, f.id);
      const what = f.kind === 'smart' ? 'smart folder' : 'folder';
      if (!window.confirm(`Delete the ${what} "${f.name}"?${deleteExtra(folders, gone, f.id)}`)) return;
      run(async () => {
        await del(`/folder/${f.id}`, { body: { version: f.version } });
        const m = /^\/folder\/(\d+)/.exec(loc.pathname);
        if (m && gone.has(Number(m[1]))) nav('/');
      });
    },
    download: (f) => zip.download(folderZipSource(f, subfolders)),
    canPractice: can('practice:use'),
    practice: (f) => nav(practiceHref({ kind: 'folder', id: f.id, subfolders: f.kind === 'folder' && subfolders && folders.some((x) => x.kind === 'folder' && x.parent === f.id) })),
    subfolders,
    setSubfolders,
    addSubfolder: (f) => requestNewSubfolder(f.id),
  };
}

/** The top of a folder's menu where it is a sheet. */
export const folderHeader = (f: Folder): SheetHeader => ({ title: f.name, detail: `${f.kind === 'smart' ? 'Smart folder' : 'Folder'} · ${plural(f.itemCount ?? 0, 'item')}` });

interface MenuAtProps {
  at: { x: number; y: number };
  header: SheetHeader;
  onClose: () => void;
  children: ReactNode;
}

/** A right-click or long press menu with custom content: at the cursor or finger, or a sheet on a phone. */
export function MenuAt(props: MenuAtProps) {
  if (useSheets())
    return (
      <Sheet header={props.header} onClose={props.onClose}>
        {props.children}
      </Sheet>
    );
  return <PanelAt {...props} />;
}

/** A panel at the cursor. Closes on Escape or a click outside. */
function PanelAt({ at, onClose, children }: MenuAtProps) {
  const { panel, pos } = useMenuPlacement(at);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!panel.current?.contains(e.target as Node) && !onBackdrop(e)) close.current();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, []);
  return (
    <>
      <Backdrop level={80} onClose={onClose} />
      {createPortal(
        <div ref={panel} className={s.menuAt} style={pos ?? { left: at.x, top: at.y, visibility: 'hidden' }}>
          {children}
        </div>,
        document.body,
      )}
    </>
  );
}

export function FolderMenu({ folder, actions, close, onRename, hasChildren = false }: { folder: Folder; actions: FolderMenuActions; close: () => void; onRename: () => void; hasChildren?: boolean }) {
  const [moving, setMoving] = useState(false);
  const [picking, setPicking] = useState(false);
  // the icon submenu: where it sits on screen, or null when closed
  const [iconsAt, setIconsAt] = useState<{ left: number; top: number } | null>(null);
  const iconsTimer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(iconsTimer.current), []);
  // On touch the icons take the menu's place instead: nothing hovers, and a phone has no room beside it.
  const touch = useIsTouch();
  const [icons, setIcons] = useState(false);
  useBackCloses(icons, () => setIcons(false));
  const showIcons = (anchor: HTMLElement | null, delay: number) => {
    window.clearTimeout(iconsTimer.current);
    iconsTimer.current = window.setTimeout(() => {
      if (!anchor) return setIconsAt(null);
      // beside the item, flipped left when there's no room on the right
      const r = anchor.getBoundingClientRect();
      const left = r.right + ICON_MENU_W + 12 > window.innerWidth ? r.left - ICON_MENU_W - 8 : r.right + 8;
      const top = Math.max(8, Math.min(r.top - 9, window.innerHeight - ICON_MENU_H - 8));
      setIconsAt({ left, top });
    }, delay);
  };
  if (picking)
    return (
      <ColorPicker
        initial={folder.color}
        onCancel={() => setPicking(false)}
        onPick={(color) => {
          close();
          if (color !== folder.color) actions.setLook(folder, { color });
        }}
      />
    );
  const iconPicker = (
    <IconPicker
      current={folder.icon}
      color={folder.color}
      onPick={(icon) => {
        close();
        if (icon !== folder.icon) actions.setLook(folder, { icon });
      }}
    />
  );
  if (icons)
    return (
      <div className={s.menu}>
        <button type="button" className={cx(s.menuItem, s.menuBack)} aria-label="Back from Change icon" onClick={() => setIcons(false)}>
          <ChevronLeft size={18} aria-hidden />
          Change icon
        </button>
        {iconPicker}
      </div>
    );
  if (moving)
    return (
      <FolderPicker
        exclude={actions.subtree(folder)}
        onTopLevel={
          folder.parent === null
            ? undefined
            : () => {
                actions.move(folder, null);
                close();
              }
        }
        onPick={(target) => {
          actions.move(folder, target.id);
          close();
        }}
      />
    );
  const item = (icon: ReactNode, label: string, run: () => void, danger = false) => (
    <button
      type="button"
      role="menuitem"
      className={cx(s.menuItem, danger && s.menuDanger)}
      onMouseEnter={() => showIcons(null, 150)}
      onClick={() => {
        run();
      }}
    >
      {icon}
      {label}
    </button>
  );
  return (
    <div role="menu" aria-label={`${folder.name} actions`} className={s.menu}>
      {hasChildren && (
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={actions.subfolders}
          className={s.menuItem}
          onClick={() => {
            close();
            actions.setSubfolders(!actions.subfolders);
          }}
        >
          <FolderTree size={14} aria-hidden />
          Show subfolder contents
          {actions.subfolders && <Check size={14} aria-hidden className={s.menuCheck} />}
        </button>
      )}
      {actions.canEdit &&
        item(<Pencil size={14} aria-hidden />, 'Rename', () => {
          close();
          onRename();
        })}
      {actions.canCreate &&
        folder.kind === 'folder' &&
        item(<FolderPlus size={14} aria-hidden />, 'New subfolder', () => {
          close();
          actions.addSubfolder(folder);
        })}
      {actions.canEdit && (
        <>
          <MenuSeparator />
          <button
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={iconsAt !== null}
            className={cx(s.menuItem, iconsAt && s.menuItemOpen)}
            onMouseEnter={(e) => !touch && showIcons(e.currentTarget, 100)}
            onClick={(e) => (touch ? setIcons(true) : showIcons(iconsAt ? null : e.currentTarget, 0))}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                showIcons(e.currentTarget, 0);
              }
            }}
          >
            <Shapes size={14} aria-hidden />
            Change icon
            <ChevronRight size={14} aria-hidden className={s.menuChevron} />
          </button>
          {iconsAt && (
            <div role="menu" aria-label="Icons" className={s.iconMenu} style={iconsAt} onMouseEnter={() => window.clearTimeout(iconsTimer.current)}>
              {iconPicker}
            </div>
          )}
          <div onMouseEnter={() => showIcons(null, 150)}>
            <ColorDots
              current={folder.color}
              onPick={(color) => {
                close();
                if (color !== folder.color) actions.setLook(folder, { color });
              }}
              onCustom={() => setPicking(true)}
            />
          </div>
        </>
      )}
      {actions.canAutoTag &&
        folder.kind === 'folder' &&
        item(<Tag size={14} aria-hidden />, 'Auto-tags…', () => {
          close();
          openAutoTags(folder.id);
        })}
      {(actions.canEdit || (actions.canAutoTag && folder.kind === 'folder')) && <MenuSeparator />}
      {actions.canEdit && item(<FolderInput size={14} aria-hidden />, 'Move to…', () => setMoving(true))}
      {actions.canPractice &&
        item(<Timer size={14} aria-hidden />, 'Start drawing practice…', () => {
          close();
          actions.practice(folder);
        })}
      {actions.canDownload &&
        item(<Download size={14} aria-hidden />, touch ? 'Save to device (zip)' : 'Download as zip', () => {
          close();
          actions.download(folder);
        })}
      {actions.canDelete &&
        item(
          <Trash2 size={14} aria-hidden />,
          'Delete',
          () => {
            close();
            actions.remove(folder);
          },
          true,
        )}
    </div>
  );
}

/** Inline name field: Enter or leaving it saves, Esc cancels (passes null). */
export function NameInput({ initial = '', label, onDone, className }: { initial?: string; label: string; onDone: (name: string | null) => void; className?: string }) {
  const [value, setValue] = useState(initial);
  const done = useRef(false);
  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(name);
  };
  return (
    <input
      className={cx(s.nameInput, className)}
      aria-label={label}
      placeholder="Folder name"
      autoFocus
      value={value}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish(value.trim() || null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(value.trim() || null);
        if (e.key === 'Escape') finish(null);
      }}
    />
  );
}

