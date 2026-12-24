import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Filter, Folder as FolderIcon, LayoutDashboard } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { get } from '@/api/client';
import { useCan, useFolders } from '@/api/queries';
import type { Folder, MicroItem, Paged } from '@/api/types';
import { cx } from '@/components/ui';
import { StackCard, type StackImage } from '@/components/ui/StackCard';
import { toast } from '@/components/ui/Toast';
import { bulk, invalidateLibrary } from '@/features/items/bulk';
import { usePrefSize, usePrefSubfoldersCollapsed } from '@/lib/prefs';
import { useInView } from '@/lib/useInView';
import { FolderGlyph, tintedText } from './FolderGlyph';
import { FolderMenu, folderHeader, MenuAt, NameInput, useFolderMenuActions, type FolderMenuActions } from './FolderMenu';
import { useBoards } from '@/features/boards/api';
import { BOARD_TYPE, boardDragProps } from '@/features/boards/folderDrop';
import type { BoardSummary } from '@/features/boards/types';
import { useBoardMenu } from '@/features/boards/useBoardMenu';
import { plural } from '@/lib/format';
import { folderContents } from './inFolder';
import { ITEMS_TYPE, useItemDrop } from './useItemDrop';
import s from './InFolderSection.module.css';

/** A section header line: label, count, and a rule to the right. Collapsible when given onToggle. */
export function SectionHeader({ label, count, collapsed, onToggle }: { label: string; count?: number; collapsed?: boolean; onToggle?: () => void }) {
  const inner: ReactNode = (
    <>
      {onToggle && <ChevronDown size={14} aria-hidden className={cx(s.chevron, collapsed && s.chevronShut)} />}
      {label}
      {count !== undefined && <span className={s.count}>({count.toLocaleString('en-US')})</span>}
      <span className={s.rule} aria-hidden />
    </>
  );
  return onToggle ? (
    <button type="button" className={cx(s.header, s.headerButton)} aria-expanded={!collapsed} onClick={onToggle}>
      {inner}
    </button>
  ) : (
    <div className={s.header}>{inner}</div>
  );
}

/** What else a folder's contents mean on its page: its subfolders, smart folders and boards. */
export function useFolderContents(folderId: number) {
  const can = useCan();
  const folders = useFolders().data;
  const boards = useBoards(can('boards:list')).data;
  return useMemo(() => folderContents(folderId, folders ?? [], boards ?? []), [folderId, folders, boards]);
}

/**
 * The "In this folder" strip above a folder's items: subfolders, smart
 * folders and boards as cards. Renders nothing when there are none.
 */
export function InFolderSection({ folderId, includeSubfolders }: { folderId: number; includeSubfolders: boolean }) {
  const [size] = usePrefSize();
  const folders = useFolders().data;
  const contents = useFolderContents(folderId);
  const [collapsed, setCollapsed] = usePrefSubfoldersCollapsed();
  const actions = useFolderMenuActions({ onError: (e) => toast(e instanceof Error ? e.message : 'Something went wrong.', 'error') });
  const boardMenu = useBoardMenu(undefined, folderId);
  const total = contents.folders.length + contents.boards.length;
  if (total === 0) return null;
  // cards follow the tile size, a bit smaller
  const cardW = Math.round(Math.min(240, Math.max(140, size * 0.8)));
  return (
    <section aria-label="In this folder" className={s.section}>
      <SectionHeader label="In this folder" count={total} collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} />
      {!collapsed && (
        <div className={s.cards} style={{ '--card-w': `${cardW}px` } as React.CSSProperties}>
          {contents.folders.map((f) =>
            f.kind === 'smart' ? (
              <SmartCard key={f.id} folder={f} actions={actions} />
            ) : (
              <SubfolderCard key={f.id} folder={f} tree={includeSubfolders} actions={actions} hasChildren={(folders ?? []).some((x) => x.parent === f.id)} />
            ),
          )}
          {contents.boards.map((b) => (
            <BoardCard key={b.id} board={b} folderId={folderId} onMenu={(e) => boardMenu.menu(e, b)} />
          ))}
        </div>
      )}
      {boardMenu.element}
    </section>
  );
}

/** What a folder's card and a smart folder's card share: renaming in place and the right-click menu. */
function useFolderCard(folder: Folder, actions: FolderMenuActions, hasMenu: boolean, hasChildren?: boolean) {
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const [renaming, setRenaming] = useState(false);
  return {
    menuOpen: !!menuAt,
    props: {
      name: renaming ? (
        <NameInput
          initial={folder.name}
          label={`New name for ${folder.name}`}
          className={s.rename}
          onDone={(name) => {
            setRenaming(false);
            if (name && name !== folder.name) actions.rename(folder, name);
          }}
        />
      ) : (
        folder.name
      ),
      nameColor: tintedText(folder.color),
      onClick: (e: React.MouseEvent) => {
        if (renaming) e.preventDefault();
      },
      onContextMenu: (e: React.MouseEvent) => {
        if (!hasMenu) return;
        e.preventDefault();
        setMenuAt({ x: e.clientX, y: e.clientY });
      },
    },
    menu: menuAt && (
      <MenuAt at={menuAt} header={folderHeader(folder)} onClose={() => setMenuAt(null)}>
        <FolderMenu folder={folder} actions={actions} close={() => setMenuAt(null)} onRename={() => setRenaming(true)} hasChildren={hasChildren} />
      </MenuAt>
    ),
  };
}

/** A smart folder's card: its newest results stacked. It fills itself, so drops are refused. */
function SmartCard({ folder, actions }: { folder: Folder; actions: FolderMenuActions }) {
  const [ref, visible] = useInView<HTMLAnchorElement>();
  const [refused, setRefused] = useState(false);
  const count = folder.itemCount;
  const latest = useQuery({
    queryKey: ['items', 'smartCovers', folder.id, folder.query],
    enabled: visible && !!count,
    queryFn: () => get<Paged<MicroItem>>('/items/', { query: { query: folder.query ?? '', limit: 3, fields: 'id,thumbnailUrl,dominantColor' } }).then((r) => r.results),
    staleTime: 60_000,
  });
  const images: StackImage[] = (latest.data ?? []).filter((p) => p.thumbnailUrl).map((p) => ({ url: p.thumbnailUrl!, color: p.dominantColor }));
  const card = useFolderCard(folder, actions, actions.canEdit || actions.canDelete || actions.canDownload);
  return (
    <>
      <StackCard
        ref={ref}
        to={`/folder/${folder.id}`}
        draggable={false}
        images={images}
        loading={!!count && images.length === 0 && !latest.isError}
        placeholder={<Filter size={30} strokeWidth={1.6} aria-hidden />}
        icon={<FolderGlyph folder={folder} size={14} />}
        detail={refused ? <span className={s.refused}>Can't file here</span> : `Smart folder · ${plural(count ?? 0, 'item')}`}
        className={cx(card.menuOpen && s.menuOpen, refused && s.refusedCard)}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes(ITEMS_TYPE) || e.dataTransfer.types.includes(BOARD_TYPE)) setRefused(true);
        }}
        onDragLeave={() => setRefused(false)}
        onDrop={() => setRefused(false)}
        {...card.props}
      />
      {card.menu}
    </>
  );
}

/** A board filed in this folder: its preview; drag it onto another folder to move it there. */
function BoardCard({ board, folderId, onMenu }: { board: BoardSummary; folderId: number; onMenu: (e: React.MouseEvent) => void }) {
  const can = useCan();
  const images: StackImage[] = board.previewUrl ? [{ url: board.previewUrl }] : [];
  return (
    <StackCard
      to={`/board/${board.id}`}
      images={images}
      placeholder={<LayoutDashboard size={30} strokeWidth={1.6} aria-hidden />}
      icon={<LayoutDashboard size={14} aria-hidden color="var(--muted)" style={{ flex: 'none' }} />}
      name={board.name}
      detail={board.elementCount ? `Board · ${plural(board.itemCount, 'item')}` : 'Empty board'}
      onContextMenu={onMenu}
      {...(can('boards:edit:folders') ? boardDragProps(board, folderId) : { draggable: false })}
    />
  );
}

function SubfolderCard({ folder, tree, actions, hasChildren }: { folder: Folder; tree: boolean; actions: FolderMenuActions; hasChildren: boolean }) {
  const qc = useQueryClient();
  const can = useCan();
  const [ref, visible] = useInView<HTMLAnchorElement>();
  const count = (tree ? folder.treeItemCount : folder.itemCount) ?? 0;
  const latest = useQuery({
    queryKey: ['items', 'folderCovers', folder.id, tree],
    enabled: visible && count > 0,
    queryFn: () =>
      get<Paged<MicroItem>>('/items/', { query: { query: `${tree ? 'folder-tree' : 'folder'}:${folder.id}`, limit: 3, fields: 'id,thumbnailUrl,dominantColor' } }).then((r) => r.results),
    staleTime: 60_000,
  });
  // the folder's cover in front, then its latest items
  const images = useMemo(() => {
    const seen = new Set<string>();
    const out: StackImage[] = [];
    for (const p of [folder.coverItem, ...(latest.data ?? [])]) {
      if (!p?.thumbnailUrl || seen.has(p.thumbnailUrl)) continue;
      seen.add(p.thumbnailUrl);
      out.push({ url: p.thumbnailUrl, color: p.dominantColor });
    }
    return out.slice(0, 3);
  }, [folder.coverItem, latest.data]);
  const drop = useItemDrop(
    can('items:edit:folders')
      ? async (ids) => {
          const added = await bulk.fileInto(folder.id, ids);
          invalidateLibrary(qc);
          return added;
        }
      : null,
  );
  const card = useFolderCard(folder, actions, hasChildren || actions.canEdit || actions.canDelete || actions.canCreate || actions.canDownload, hasChildren);
  return (
    <>
      <StackCard
        ref={ref}
        to={`/folder/${folder.id}`}
        draggable={false}
        images={images}
        loading={count > 0 && images.length === 0}
        placeholder={<FolderIcon size={30} strokeWidth={1.6} aria-hidden />}
        icon={<FolderGlyph folder={folder} size={14} open={hasChildren} />}
        detail={drop.flash ?? (count ? plural(count, 'item') : 'Empty')}
        active={drop.over}
        className={card.menuOpen ? s.menuOpen : undefined}
        {...card.props}
        {...(drop.props as object)}
      />
      {card.menu}
    </>
  );
}
