import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ChevronDown,
  ChevronRight,
  FolderSearch,
  Inbox,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  Tag,
  Timer,
  Trash2,
  Upload,
  UserRound,
  Wrench,
  X,
} from 'lucide-react';
import { useTools } from '@/features/tools/useTools';
import { useUpdateAvailable } from '@/features/updates/api';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { signOut } from '@/api/auth';
import { post } from '@/api/client';
import { qk, useCan, useFolders, useMe, useItemCount } from '@/api/queries';
import { useSession } from '@/api/session';
import type { Folder } from '@/api/types';
import { IconButton, cx } from '@/components/ui';
import { Popover } from '@/components/ui/Popover';
import { Tooltip } from '@/components/ui/Tooltip';
import { mediaUrl } from '@/lib/media';
import { autoTagsLabel } from '@/features/folders/autoTags';
import { FolderGlyph, tintedText } from '@/features/folders/FolderGlyph';
import { TABS as GOTO_TABS } from '@/features/goto/goto';
import { openGoTo } from '@/features/goto/store';
import { FolderMenu, folderHeader, NameInput, useFolderMenuActions, useNewSubfolderRequests, type FolderMenuActions } from '@/features/folders/FolderMenu';
import { useBoards } from '@/features/boards/api';
import { ITEMS_TYPE, useItemDrop } from '@/features/folders/useItemDrop';
import { BOARD_TYPE, useBoardDrop } from '@/features/boards/folderDrop';
import { bulk, invalidateLibrary } from '@/features/items/bulk';
import { moveToTrash } from '@/features/items/trash';
import { useDevicePref } from '@/lib/devicePref';
import { useBackCloses } from '@/lib/backCloses';
import { useIsPhone } from '@/lib/device';
import { setDrawerOpen, useDrawerOpen } from '@/lib/drawer';
import { useScrollLock } from '@/lib/scrollLock';
import { SIDEBAR, clampWidth, useSidebarOpen, useSidebarWidth } from '@/lib/shellLayout';
import { BarButton } from '@/components/ui/PhoneBar';
import { ResizeHandle } from '@/components/ui/ResizeHandle';
import { keyHint, withKey } from '@/lib/shortcuts';
import { buildTree, subtreeIds, visibleNodes } from './folderTree';
import { LogoMark } from './Logo';
import s from './Sidebar.module.css';

// one empty list for every render, so memos that depend on it hold
const NO_FOLDERS: never[] = [];

const fmt = (n: number | undefined) => (n === undefined ? '' : n.toLocaleString('en-US'));

function NavItem({
  to,
  icon,
  label,
  count,
  accentCount,
  dangerCount,
  mark,
  end,
  onDropItems,
}: {
  to: string;
  icon: ReactNode;
  label: string;
  count?: number;
  accentCount?: boolean;
  dangerCount?: boolean;
  mark?: string;
  end?: boolean;
  onDropItems?: ((ids: number[]) => Promise<unknown>) | null;
}) {
  const drop = useItemDrop(onDropItems ?? null);
  return (
    <NavLink to={to} end={end} className={({ isActive }) => cx(s.item, isActive && s.itemActive, drop.over && s.dropOver)} {...drop.props}>
      {icon}
      <span className={s.itemLabel}>{label}</span>
      {mark && (
        <span className={s.mark}>
          <span className={s.markDot} aria-hidden />
          {mark}
        </span>
      )}
      {drop.flash ? (
        <span className={s.flash}>{drop.flash}</span>
      ) : (
        count !== undefined && count > 0 && <span className={cx(s.count, accentCount && s.countAccent, dangerCount && s.countDanger)}>{fmt(count)}</span>
      )}
    </NavLink>
  );
}

const FOLDER_TYPE = 'application/x-pinako-folder';

/** Items or a board being dragged from a list or a card. */
const isLibraryDrag = (e: React.DragEvent) => e.dataTransfer.types.includes(ITEMS_TYPE) || e.dataTransfer.types.includes(BOARD_TYPE);

type DropZone = 'before' | 'inside' | 'after';

/** Where a dragged folder would land on this row: top quarter, middle, bottom quarter (a leaf: top or bottom half). */
function zoneAt(e: React.DragEvent, leaf = false): DropZone {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const y = (e.clientY - r.top) / r.height;
  if (leaf) return y < 0.5 ? 'before' : 'after';
  return y < 0.28 ? 'before' : y > 0.72 ? 'after' : 'inside';
}

interface FolderActions extends FolderMenuActions {
  canFileBoards: boolean;
  dragging: number | null;
  setDragging: (id: number | null) => void;
  /** Ids the dragged folder can't go into (itself and its subfolders). */
  blocked: ReadonlySet<number>;
  drop: (target: Folder, zone: DropZone) => void;
}

function FolderRow({
  folder,
  depth,
  hasChildren,
  collapsed,
  onToggle,
  canDrop,
  actions,
}: {
  folder: Folder;
  depth: number;
  hasChildren: boolean;
  collapsed: boolean;
  onToggle: () => void;
  canDrop: boolean;
  actions: FolderActions;
}) {
  const qc = useQueryClient();
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const smart = folder.kind === 'smart';
  const count = smart ? folder.itemCount : actions.subfolders ? folder.treeItemCount : folder.itemCount;
  const autoTags = autoTagsLabel(folder);
  const [zone, setZone] = useState<DropZone | null>(null);
  const drop = useItemDrop(
    canDrop && !smart
      ? async (ids) => {
          const added = await bulk.fileInto(folder.id, ids);
          invalidateLibrary(qc);
          return added;
        }
      : null,
  );
  const boardDrop = useBoardDrop(smart ? null : folder, actions.canFileBoards);
  // Items or boards dragged over a smart folder: it fills itself, so it says no.
  const [refused, setRefused] = useState(false);
  const hasMenu = hasChildren || actions.canEdit || actions.canDelete || actions.canCreate || actions.canDownload;
  const itemProps = drop.props as Partial<Record<'onDragOver' | 'onDragLeave' | 'onDrop', (e: React.DragEvent) => void>>;
  const folderDrag = actions.dragging !== null;
  const canTake = folderDrag && actions.dragging !== folder.id && !actions.blocked.has(folder.id);
  const flash = drop.flash ?? boardDrop.flash;

  return (
    <div
      className={cx(
        s.row,
        (drop.over || boardDrop.over) && s.dropOver,
        refused && s.dropRefused,
        menuOpen && s.rowMenuOpen,
        zone === 'inside' && s.dropOver,
        zone === 'before' && s.dropBefore,
        zone === 'after' && s.dropAfter,
        actions.dragging === folder.id && s.dragging,
      )}
      style={{ paddingLeft: depth * 16 }}
      draggable={actions.canEdit && !renaming}
      onDragStart={(e) => {
        if (!actions.canEdit) return;
        e.dataTransfer.setData(FOLDER_TYPE, String(folder.id));
        e.dataTransfer.effectAllowed = 'move';
        actions.setDragging(folder.id);
      }}
      onDragEnd={() => actions.setDragging(null)}
      onDragOver={(e) => {
        if (folderDrag) {
          if (!canTake) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          // nothing goes inside a smart folder: only before or after it
          setZone(zoneAt(e, smart));
          return;
        }
        if (smart) {
          if (isLibraryDrag(e)) setRefused(true);
          return;
        }
        itemProps.onDragOver?.(e);
        boardDrop.props.onDragOver(e);
      }}
      onDragLeave={(e) => {
        setZone(null);
        setRefused(false);
        itemProps.onDragLeave?.(e);
        boardDrop.props.onDragLeave();
      }}
      onDrop={(e) => {
        if (folderDrag) {
          e.preventDefault();
          const z = zoneAt(e, smart);
          setZone(null);
          actions.setDragging(null);
          if (canTake) actions.drop(folder, z);
          return;
        }
        setRefused(false);
        if (e.dataTransfer.types.includes(BOARD_TYPE)) boardDrop.props.onDrop(e);
        else itemProps.onDrop?.(e);
      }}
      onContextMenu={(e) => {
        if (!hasMenu) return;
        e.preventDefault();
        setMenuOpen(true);
      }}
    >
      {Array.from({ length: depth }, (_, k) => (
        <span key={k} className={s.guide} style={{ left: k * 16 + 10 }} aria-hidden />
      ))}
      {hasChildren ? (
        <button
          className={s.chev}
          aria-label={collapsed ? `Expand ${folder.name}` : `Collapse ${folder.name}`}
          aria-expanded={!collapsed}
          onClick={onToggle}
        >
          {collapsed ? <ChevronRight size={12} aria-hidden /> : <ChevronDown size={12} aria-hidden />}
        </button>
      ) : (
        <span className={s.chevSpace} />
      )}
      {renaming ? (
        <NameInput
          initial={folder.name}
          label={`New name for ${folder.name}`}
          onDone={(name) => {
            setRenaming(false);
            if (name && name !== folder.name) actions.rename(folder, name);
          }}
        />
      ) : (
        <NavLink to={`/folder/${folder.id}`} draggable={false} className={({ isActive }) => cx(s.item, s.folderLink, isActive && s.itemActive)}>
          <FolderGlyph folder={folder} open={hasChildren && !collapsed} />
          <span className={s.itemLabel} style={{ color: tintedText(folder.color) }}>
            {folder.name}
          </span>
          {autoTags && (
            <Tooltip label={autoTags} delay={400}>
              <span className={s.autoTagMark} role="img" aria-label={autoTags}>
                <Tag size={12} aria-hidden />
              </span>
            </Tooltip>
          )}
          {refused ? (
            <span className={s.refusedNote}>Can't file here</span>
          ) : flash ? (
            <span className={s.flash}>{flash}</span>
          ) : (
            !!count && <span className={s.count}>{fmt(count)}</span>
          )}
        </NavLink>
      )}
      {hasMenu && !renaming && (
        <Popover
          align="left"
          sheet={folderHeader(folder)}
          open={menuOpen}
          onOpenChange={setMenuOpen}
          trigger={({ open, toggle }) => (
            <button className={s.more} aria-label={`${folder.name} actions`} aria-haspopup="menu" aria-expanded={open} title="Folder actions" onClick={toggle}>
              <MoreHorizontal size={14} aria-hidden />
            </button>
          )}
        >
          {(close) => <FolderMenu folder={folder} actions={actions} close={close} onRename={() => setRenaming(true)} hasChildren={hasChildren} />}
        </Popover>
      )}
    </div>
  );
}

/**
 * The signed-in user's picture, or their initial. The server gives files as
 * paths from the site's root ("data/avatars/..."), so the URL goes through
 * mediaUrl: used as-is it would resolve under the current route and fail on
 * pages like /folder/3. A failed load shows the initial until the URL changes.
 */
function Avatar({ url, name, className }: { url: string | undefined; name: string; className?: string }) {
  const src = url ? mediaUrl(url) : '';
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span className={cx(s.avatar, className)}>
      {src && failed !== src ? <img src={src} alt="" onError={() => setFailed(src)} /> : name.charAt(0).toUpperCase()}
    </span>
  );
}

const closeDrawer = () => setDrawerOpen(false);

/** The sidebar on the phone layout: slides in from the left over the dimmed page, opened by the top bar's menu button. */
function Drawer({ children }: { children: ReactNode }) {
  const open = useDrawerOpen();
  const box = useRef<HTMLDivElement>(null);
  const { key } = useLocation();
  useBackCloses(open, closeDrawer);
  useScrollLock(open);
  // Going anywhere closes it, and so does the window growing out of the phone layout.
  useEffect(() => closeDrawer, [key]);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      // A menu or dialog opened from the drawer closes first.
      if (e.key !== 'Escape' || document.querySelector('[role="dialog"]:not([data-drawer])')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      closeDrawer();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-menu-button]')?.focus({ preventScroll: true }));
    };
  }, [open]);
  return (
    <>
      <div className={cx(s.dim, open && s.drawerOpen)} onClick={closeDrawer} />
      <div
        ref={box}
        data-drawer
        // Only while open: page keys stand back while there is a dialog.
        role={open ? 'dialog' : undefined}
        aria-modal={open || undefined}
        aria-label="Menu"
        hidden={false}
        className={cx(s.drawer, open && s.drawerOpen)}
        // A row for the page already shown goes nowhere, but still closes the menu.
        onClick={(e) => (e.target as HTMLElement).closest('a') && closeDrawer()}
      >
        {children}
      </div>
    </>
  );
}

export function Sidebar() {
  const [open, setOpen] = useSidebarOpen();
  const [width, setWidth] = useSidebarWidth();
  const phone = useIsPhone();
  const session = useSession();
  const me = useMe().data;
  const can = useCan();
  const nav = useNavigate();
  const qc = useQueryClient();
  const all = useItemCount('').data;
  const inbox = useItemCount('special:inbox').data;
  const trash = useItemCount('special:trash').data;
  const review = useItemCount('special:unconfirmed').data;
  const { tools: toolList, autotag: autotagStatus, importFolder: importStatus, failedImports } = useTools();
  // Finished auto-tag jobs and imports change the Needs review and Inbox counts.
  const doneToday = autotagStatus?.doneToday;
  const importedToday = importStatus?.counts.doneToday;
  useEffect(() => {
    if (doneToday !== undefined || importedToday !== undefined) qc.invalidateQueries({ queryKey: ['count'] });
  }, [doneToday, importedToday, qc]);
  const boardCount = useBoards(can('boards:list')).data?.length;
  const updateAvailable = useUpdateAvailable();
  const folders = useFolders().data ?? NO_FOLDERS;
  const [collapsedList, setCollapsed] = useDevicePref<number[]>('sidebar.collapsed', []);
  const collapsed = useMemo(() => new Set(collapsedList), [collapsedList]);
  // regular and smart folders share the tree; smart ones are leaves
  const tree = useMemo(() => buildTree(folders), [folders]);
  const rows = useMemo(() => visibleNodes(tree, collapsed), [tree, collapsed]);
  // undefined: not adding; null: a top-level folder; a number: a subfolder of it.
  const [addingUnder, setAddingUnder] = useState<number | null | undefined>(undefined);
  const [dragging, setDragging] = useState<number | null>(null);
  const [headOver, setHeadOver] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const showError = (e: unknown) => {
    setError(e instanceof Error ? e.message : 'Something went wrong.');
    setTimeout(() => setError(null), 5000);
  };
  const refresh = () => qc.invalidateQueries({ queryKey: qk.folders });

  const create = useMutation({
    mutationFn: ({ name, parent }: { name: string; parent: number | null }) => post<Folder>('/folders', { body: { name, parent } }),
    onSuccess: (folder) => {
      refresh();
      nav(`/folder/${folder.id}`);
    },
    onError: showError,
  });

  const expand = (id: number) => {
    if (collapsed.has(id)) setCollapsed((prev) => prev.filter((x) => x !== id));
  };
  const menuActions = useFolderMenuActions({
    onError: showError,
    onMoved: (parent) => parent !== null && expand(parent),
  });
  const { move } = menuActions;
  useNewSubfolderRequests((id) => {
    // its name is typed in the tree
    if (phone) setDrawerOpen(true);
    expand(id);
    setAddingUnder(id);
  });

  const blocked = useMemo(() => (dragging === null ? new Set<number>() : subtreeIds(folders, dragging)), [folders, dragging]);

  const actions: FolderActions = {
    ...menuActions,
    canFileBoards: can('boards:edit:folders'),
    dragging,
    setDragging,
    blocked,
    drop: (target, zone) => {
      const moving = folders.find((f) => f.id === dragging);
      if (!moving) return;
      if (zone === 'inside') return target.kind === 'folder' ? move(moving, target.id) : undefined;
      const siblings = folders
        .filter((f) => f.parent === target.parent && f.id !== moving.id)
        .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
      const at = siblings.findIndex((f) => f.id === target.id);
      return move(moving, target.parent, zone === 'before' ? at : at + 1);
    },
  };

  const newFolderInput = (parent: number | null, depth: number) => (
    <div className={s.row} style={{ paddingLeft: depth * 16 + 20 }}>
      <NameInput
        label={parent === null ? 'New folder name' : 'New subfolder name'}
        onDone={(name) => {
          setAddingUnder(undefined);
          if (name) create.mutate({ name, parent });
        }}
      />
    </div>
  );

  const toggle = (id: number) =>
    setCollapsed((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const trashDrop = can('items:delete')
    ? async (ids: number[]) => {
        const failed = await moveToTrash(qc, ids);
        if (failed) throw new Error('Some items could not be moved.');
        return ids.length;
      }
    : null;
  const tools = dests([
    { to: '/tags', icon: <Tag size={16} aria-hidden />, label: 'Tags' },
    { to: '/artists', icon: <UserRound size={16} aria-hidden />, label: 'Artists' },
    toolList.length > 0 && { to: '/tools', icon: <Wrench size={16} aria-hidden />, label: 'Tools', count: failedImports, dangerCount: true },
    { to: '/settings', icon: <Settings size={16} aria-hidden />, label: 'Settings', mark: updateAvailable ? 'Update' : undefined },
  ]);
  const library = dests([
    { to: '/', end: true, icon: <LayoutGrid size={16} aria-hidden />, label: 'All items', count: all },
    { to: '/inbox', icon: <Inbox size={16} aria-hidden />, label: 'Inbox', count: inbox, accentCount: true },
    (review ?? 0) > 0 && { to: '/review', icon: <Check size={16} aria-hidden />, label: 'Needs review', count: review, accentCount: true },
    can('items:create') && { to: '/upload', icon: <Upload size={16} aria-hidden />, label: 'Upload' },
    { to: '/trash', icon: <Trash2 size={16} aria-hidden />, label: 'Trash', count: trash, onDropItems: trashDrop },
  ]);
  const work = dests([
    can('boards:list') && { to: '/boards', icon: <LayoutDashboard size={16} aria-hidden />, label: 'All boards', count: boardCount },
    can('practice:use') && { to: '/practice', icon: <Timer size={16} aria-hidden />, label: 'Practice' },
  ]);
  const canGoTo = GOTO_TABS.some((t) => can(t.privilege));
  const goTo = () => {
    closeDrawer();
    openGoTo();
  };
  const leave = async () => {
    await signOut();
    qc.clear();
    nav('/login');
  };

  if (!open && !phone) {
    return (
      <nav aria-label="Library" className={s.rail}>
        <RailButton label={withKey('Show sidebar', 'anywhere.sidebar')} onClick={() => setOpen(true)}>
          <PanelLeftOpen size={17} aria-hidden />
        </RailButton>
        <div className={s.railGroup}>
          {library.map((d) => (
            <RailItem key={d.to} {...d} />
          ))}
        </div>
        {work.length > 0 && (
          <div className={s.railGroup}>
            {work.map((d) => (
              <RailItem key={d.to} {...d} />
            ))}
          </div>
        )}
        {canGoTo && (
          <div className={s.railGroup}>
            <RailButton label={withKey('Go to folder', 'anywhere.goto')} onClick={openGoTo}>
              <FolderSearch size={16} aria-hidden />
            </RailButton>
          </div>
        )}
        <div className={s.spacer} />
        <div className={s.railGroup}>
          {tools.map((d) => (
            <RailItem key={d.to} {...d} />
          ))}
        </div>
        {session && (
          <div className={s.railGroup}>
            <Tooltip label={session.user} align="side" delay={300}>
              <span className={s.railAvatar}>
                <Avatar url={me?.avatarUrl} name={session.user} />
              </span>
            </Tooltip>
            <RailButton label={`Sign out ${session.user}`} onClick={leave}>
              <LogOut size={16} aria-hidden />
            </RailButton>
          </div>
        )}
      </nav>
    );
  }

  const sidebar = (
    <nav aria-label="Library" className={s.sidebar} style={phone ? undefined : ({ '--sidebar-w': `${clampWidth(width, SIDEBAR)}px` } as React.CSSProperties)}>
      <div className={s.top}>
        <div className={s.brandRow}>
          <Link to="/" className={s.brand}>
            <LogoMark />
            <span className={s.brandName}>Pinako</span>
          </Link>
          {phone ? (
            <BarButton label="Close menu" onClick={closeDrawer}>
              <X size={22} strokeWidth={1.8} aria-hidden />
            </BarButton>
          ) : (
            <Tooltip label={withKey('Collapse sidebar', 'anywhere.sidebar')} align="right">
              <IconButton label={withKey('Collapse sidebar', 'anywhere.sidebar')} nativeTitle={false} size="sm" bare onClick={() => setOpen(false)}>
                <PanelLeftClose size={15} aria-hidden />
              </IconButton>
            </Tooltip>
          )}
        </div>

        <div className={s.group}>
          {library.map((d) => (
            <NavItem key={d.to} {...d} />
          ))}
        </div>
        {work.length > 0 && (
          <div className={cx(s.group, s.workGroup)}>
            {work.map((d) => (
              <NavItem key={d.to} {...d} />
            ))}
          </div>
        )}
        {canGoTo && (
          <div className={cx(s.group, s.workGroup)}>
            <button type="button" className={cx(s.item, s.goToRow)} onClick={goTo} aria-keyshortcuts={keyHint('anywhere.goto').replace(/ \+ /g, '+').replace('Ctrl', 'Control') || undefined}>
              <FolderSearch size={16} aria-hidden />
              <span className={s.itemLabel}>Go to folder</span>
              {keyHint('anywhere.goto') && <span className={s.goToKey}>{keyHint('anywhere.goto')}</span>}
            </button>
          </div>
        )}
      </div>

      <div className={s.scroll}>
        <div className={s.group}>
          <div
            className={cx(s.groupHead, headOver && s.headDrop)}
            onDragOver={(e) => {
              const f = folders.find((x) => x.id === dragging);
              if (!f || f.parent === null) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              setHeadOver(true);
            }}
            onDragLeave={() => setHeadOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setHeadOver(false);
              const f = folders.find((x) => x.id === dragging);
              setDragging(null);
              if (f && f.parent !== null) move(f, null);
            }}
          >
            <span className="section-label">{headOver ? 'Move to top level' : 'Folders'}</span>
            {can('folders:create') && (
              <button className={s.addButton} aria-label="New folder" title="New folder" onClick={() => setAddingUnder(null)}>
                <Plus size={14} aria-hidden />
              </button>
            )}
          </div>
          {addingUnder === null && newFolderInput(null, 0)}
          {rows.map(({ folder, depth, children }) => (
            <div key={folder.id} className={s.rowGroup}>
              <FolderRow
                folder={folder}
                depth={depth}
                hasChildren={children.length > 0}
                collapsed={collapsed.has(folder.id)}
                onToggle={() => toggle(folder.id)}
                canDrop={can('items:edit:folders')}
                actions={actions}
              />
              {addingUnder === folder.id && newFolderInput(folder.id, depth + 1)}
            </div>
          ))}
          {folders.length === 0 && addingUnder === undefined && <span className={s.hint}>No folders yet</span>}
        </div>

        {error && (
          <span className={s.folderError} role="alert">
            {error}
          </span>
        )}
      </div>

      <div className={s.footer}>
        {tools.map((d) => (
          <NavItem key={d.to} {...d} />
        ))}
        {session && (
          <div className={s.user}>
            <Avatar url={me?.avatarUrl} name={session.user} />
            <span className={s.who}>
              <span className={s.itemLabel} title={session.user}>
                {session.user}
              </span>
              {me && <span className={s.rank}>{me.rank}</span>}
            </span>
            <button
              className={s.signOut}
              aria-label="Sign out"
              title="Sign out"
              onClick={leave}
            >
              <LogOut size={14} aria-hidden />
            </button>
          </div>
        )}
      </div>
      {!phone && <ResizeHandle label="Resize sidebar" edge="right" width={clampWidth(width, SIDEBAR)} limits={SIDEBAR} onChange={setWidth} />}
    </nav>
  );
  return phone ? <Drawer>{sidebar}</Drawer> : sidebar;
}

/** Drops the entries the user can't see (false). */
const dests = (list: (Dest | false)[]): Dest[] => list.filter((d): d is Dest => !!d);

interface Dest {
  to: string;
  icon: ReactNode;
  label: string;
  count?: number;
  accentCount?: boolean;
  dangerCount?: boolean;
  /** A short word with a dot: something new there. */
  mark?: string;
  end?: boolean;
  onDropItems?: ((ids: number[]) => Promise<unknown>) | null;
}

function RailButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip label={label} align="side" delay={300}>
      <button type="button" className={s.railItem} aria-label={label} onClick={onClick}>
        {children}
      </button>
    </Tooltip>
  );
}

/** A destination in the collapsed sidebar: its icon, a tooltip, and a dot while Inbox or Needs review have items. */
function RailItem({ to, icon, label, count, accentCount, dangerCount, mark, end, onDropItems }: Dest) {
  const drop = useItemDrop(onDropItems ?? null);
  const dot = !!mark || ((accentCount || dangerCount) && !!count);
  return (
    <Tooltip label={drop.flash ?? (mark ? `${label} · ${mark}` : count ? `${label} · ${fmt(count)}` : label)} align="side" delay={300}>
      <NavLink to={to} end={end} aria-label={mark ? `${label}, ${mark}` : label} className={({ isActive }) => cx(s.railItem, isActive && s.railActive, drop.over && s.dropOver)} {...drop.props}>
        {icon}
        {dot && <span className={cx(s.railDot, dangerCount && s.railDotDanger, mark && s.railDotMark)} aria-hidden />}
      </NavLink>
    </Tooltip>
  );
}
