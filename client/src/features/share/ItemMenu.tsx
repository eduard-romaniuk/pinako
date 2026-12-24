import { useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Copy,
  Crop,
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FileImage,
  FolderMinus,
  FolderPlus,
  Grid2x2,
  LayoutDashboard,
  Link2,
  Maximize2,
  RotateCcw,
  ScanSearch,
  Share2,
  Sparkles,
  Tag,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useCan } from '@/api/queries';
import { ContextMenu, type MenuItem } from '@/components/ui/ContextMenu';
import { Popover } from '@/components/ui/Popover';
import { toast } from '@/components/ui/Toast';
import { autotag } from '@/features/autotag/api';
import { useAddToBoard, useAddToNewBoard, useBoards } from '@/features/boards/api';
import { useZipDownload } from '@/features/downloads/useZipDownload';
import { FolderPicker } from '@/features/folders/FolderPicker';
import { useItem } from '@/features/item/api';
import { ThumbnailDialog } from '@/features/item/ThumbnailDialog';
import { bulk, invalidateLibrary } from '@/features/items/bulk';
import type { ListContext } from '@/features/items/listContext';
import { confirmDeleteForever, deleteForever, moveToTrash } from '@/features/items/trash';
import { practiceHref } from '@/features/practice/source';
import { artFormat } from '@/lib/artFiles';
import { plural } from '@/lib/format';
import { usePrefTransparentBg } from '@/lib/prefs';
import { TRANSPARENT_BG_OPTIONS } from '@/lib/transparentBg';
import { useIsTouch } from '@/lib/device';
import { mediaUrl } from '@/lib/media';
import { currentShortcutContext, menuKey } from '@/lib/shortcuts';
import { copyImageWithToast, copyLinkWithToast, downloadItem, searchByImage } from './actions';
import { canCopy, copyImageLabel, copyImageUnavailable, danbooruHref, fileName, SEARCH_SITES } from './share';
import { canShareFiles, itemHeader, shareItems, type ShareOutItem } from './shareOut';

export interface ItemMenuTarget {
  item: ShareOutItem & { inbox?: boolean; trashedTime?: string | null };
  at: { x: number; y: number };
  /** Open the item in this tab; leave out where the item is already open. */
  open?: () => void;
  /** Address for "Open in new tab". */
  href?: string;
  /** Show the item large over the list (Space). */
  view?: () => void;
  /** Other selected items, the clicked one included; the actions apply to all of them. */
  selection?: number[];
  /** How many of the selected items are in the Inbox (for Mark as filed). */
  selectionInbox?: number;
  /** The list the menu was opened in: Trash and folders have their own actions. */
  context?: ListContext;
  /** Focus the tag field for the item or the selection (E). */
  addTags?: () => void;
  /** After the items left the list (Trash, filed from the Inbox, removed from the folder). */
  onGone?: () => void;
  /** After "Delete forever", where that differs from `onGone` (the item page leaves). */
  onDeleted?: () => void;
  /** The item page: it has no Delete key, so Trash shows no hint there. */
  page?: boolean;
  /** The selection bar's More: leaves out what the bar has buttons for. */
  rest?: boolean;
  /** Items for where the menu was opened (e.g. Add note on the item page), shown first. */
  extra?: MenuItem[];
}

const ICON = { size: 15, 'aria-hidden': true } as const;

/** The top of the menu where it is a sheet: the item, or how many are selected. */
function menuHeader({ item, selection }: ItemMenuTarget) {
  if (selection && selection.length > 1) return { title: `${selection.length} items` };
  return itemHeader(item);
}

/** Thumbnail dialog for a list item: it needs the full item, so load it first. */
function ThumbnailFor({ id, onClose }: { id: number; onClose: () => void }) {
  const item = useItem(id).data;
  return item ? <ThumbnailDialog item={item} onClose={onClose} /> : null;
}

/**
 * The right-click menu for an item or a selection: the same actions as the
 * inspector, with the keys that do them. `menu` opens it, `element` renders it.
 */
export function useItemMenu() {
  const [target, setTarget] = useState<ItemMenuTarget | null>(null);
  const [folderPick, setFolderPick] = useState<{ at: { x: number; y: number }; ids: number[] } | null>(null);
  const [thumbFor, setThumbFor] = useState<number | null>(null);
  const zip = useZipDownload();
  const touch = useIsTouch();
  const [bg, setBg] = usePrefTransparentBg();
  const can = useCan();
  const qc = useQueryClient();
  const canBoards = can('boards:edit') && can('boards:list');
  const boards = useBoards(canBoards).data ?? [];
  const addToBoard = useAddToBoard();
  const addToNewBoard = useAddToNewBoard();
  const navigate = useNavigate();

  /** Run a change, refresh the lists, and report failures in a toast. */
  const run = async (job: () => Promise<number | void>, failText: string, after?: () => void) => {
    try {
      const failed = await job();
      if (failed) toast(failText.replace('{n}', plural(failed, 'item')), 'error');
      else after?.();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      invalidateLibrary(qc);
    }
  };

  const actions = {
    /** Opens the folder picker at `at` for these items. */
    addToFolder: (ids: number[], at: { x: number; y: number }) => setFolderPick({ at, ids }),
    trash: (ids: number[], after?: () => void) => void run(() => moveToTrash(qc, ids), '{n} could not be moved to Trash.', after),
    restore: (ids: number[], after?: () => void) => void run(() => bulk.restore(ids), '{n} could not be restored.', after),
    /** Asks first. */
    deleteForever: (ids: number[], after?: () => void) => {
      if (confirmDeleteForever(ids.length)) void run(() => deleteForever(qc, ids), '{n} could not be deleted.', after);
    },
  };

  const menuItems = (t: ItemMenuTarget): MenuItem[] => {
    const { item, context } = t;
    const ids = t.selection && t.selection.length > 1 ? t.selection : [item.id];
    const multi = ids.length > 1;
    const n = ids.length;
    const trash = context ? context.kind === 'trash' : !!item.trashedTime;
    const inbox = multi ? (t.selectionInbox ?? 0) > 0 : !!item.inbox;
    const list: MenuItem[] = [...(t.extra ?? [])];
    const section = () => list.length > 0;

    // Open
    if (!multi) {
      if (t.open) list.push({ label: 'Open', icon: <Eye {...ICON} />, shortcut: 'Enter', onSelect: t.open });
      if (t.href) {
        const href = t.href;
        list.push({ label: 'Open in new tab', icon: <ExternalLink {...ICON} />, onSelect: () => window.open(href, '_blank', 'noopener') });
      }
      if (t.view) list.push({ label: 'View large', icon: <Maximize2 {...ICON} />, shortcut: menuKey('itemList.lightbox'), onSelect: t.view });
    }

    // Copy and download
    const sep = section();
    if (!multi) {
      list.push(
        {
          label: copyImageLabel(item),
          icon: <Copy {...ICON} />,
          shortcut: canCopy(item) ? 'Ctrl C' : undefined,
          separator: sep,
          disabled: !canCopy(item),
          hint: copyImageUnavailable,
          onSelect: () => copyImageWithToast(item),
        },
        { label: 'Copy link', icon: <Link2 {...ICON} />, onSelect: () => copyLinkWithToast(item.id) },
        { label: touch ? 'Save to device' : 'Download', icon: <Download {...ICON} />, onSelect: () => downloadItem(item) },
      );
      // The selection bar has its own Share button.
      if (touch && !t.rest && canShareFiles()) list.push({ label: 'Share…', icon: <Share2 {...ICON} />, onSelect: () => shareItems([item]) });
      const art = artFormat(item.mimeType);
      const preview = item.previewUrl;
      if (art && preview)
        list.push({
          label: touch ? 'Save preview image to device' : 'Download preview image',
          icon: <FileImage {...ICON} />,
          onSelect: () => {
            const a = document.createElement('a');
            a.href = mediaUrl(preview);
            a.download = `${fileName(item).replace(/\.[^.]+$/, '')}.png`;
            document.body.appendChild(a);
            a.click();
            a.remove();
          },
        });
    } else {
      list.push({
        label: touch ? `Save ${n} items to device (zip)` : `Download ${n} items (zip)`,
        icon: <FileArchive {...ICON} />,
        separator: sep,
        disabled: zip.busy,
        onSelect: () => zip.download({ items: ids, name: `pinako-${n}-items` }),
      });
    }

    // Organise: the inspector's actions
    const organise: MenuItem[] = [];
    if (!trash && !t.rest && t.addTags && can('items:edit:tags')) organise.push({ label: 'Add tags', icon: <Tag {...ICON} />, shortcut: menuKey(currentShortcutContext() === 'item' ? 'item.tags' : 'itemList.tags'), onSelect: t.addTags });
    if (!trash && !t.rest && can('items:edit:folders'))
      organise.push({
        label: 'Add to folder…',
        icon: <FolderPlus {...ICON} />,
        onSelect: () => actions.addToFolder(ids, t.at),
      });
    if (!trash && canBoards)
      organise.push({
        label: 'Add to board',
        icon: <LayoutDashboard {...ICON} />,
        items: [
          ...boards.slice(0, 8).map((b) => ({ label: b.name, onSelect: () => void addToBoard(b, ids).catch(() => {}) })),
          {
            label: 'New board…',
            separator: boards.length > 0,
            onSelect: () => {
              const name = window.prompt('Name for the new board', 'Untitled board')?.trim();
              if (name) void addToNewBoard(ids, name).catch(() => {});
            },
          },
        ],
      });
    if (!trash && multi && can('practice:use'))
      organise.push({ label: 'Start drawing practice…', icon: <Timer {...ICON} />, onSelect: () => navigate(practiceHref({ kind: 'items', ids })) });
    if (!trash && can('items:autotag'))
      organise.push({
        label: 'Auto-tag',
        icon: <Sparkles {...ICON} />,
        onSelect: () =>
          void run(async () => {
            const res = multi ? await autotag.items(ids) : (await autotag.item(item.id), { items: 1 });
            toast(`Queued ${plural(res.items, 'item')} for auto-tagging`);
            void qc.invalidateQueries({ queryKey: ['autotag'] });
          }, ''),
      });
    if (!trash && !multi && can('items:edit:thumbnail'))
      organise.push({ label: 'Thumbnail…', icon: <Crop {...ICON} />, onSelect: () => setThumbFor(item.id) });
    if (!trash && inbox && can('items:edit:folders'))
      organise.push({
        label: 'Mark as filed',
        icon: <Archive {...ICON} />,
        onSelect: () => void run(() => bulk.markFiled(ids), '{n} could not be filed.', context?.kind === 'inbox' ? t.onGone : undefined),
      });
    if (context?.kind === 'folder' && can('items:edit:folders')) {
      const folderId = context.folderId;
      organise.push({
        label: 'Remove from this folder',
        icon: <FolderMinus {...ICON} />,
        onSelect: () =>
          void run(async () => {
            const removed = await bulk.removeFromFolder(folderId, ids);
            const skipped = n - removed;
            // Items only in subfolders stay.
            if (context.subfolders && skipped > 0) toast(`${plural(skipped, 'item')} of ${n} ${skipped === 1 ? 'is' : 'are'} only in subfolders, so ${skipped === 1 ? 'it stays' : 'they stay'}.`);
            else t.onGone?.();
          }, ''),
      });
    }
    if (organise.length) {
      organise[0]!.separator = section();
      list.push(...organise);
    }

    // View and look up (one item)
    if (!multi) {
      const search: MenuItem[] = can('items:reverse_search') ? SEARCH_SITES.map((site) => ({ label: site.label, onSelect: () => void searchByImage(item.id, site) })) : [];
      const md5 = item.checksumMD5;
      if (md5) search.push({ label: 'Danbooru', onSelect: () => window.open(danbooruHref(md5), '_blank', 'noopener') });
      if (search.length) list.push({ label: 'Search by image', icon: <ScanSearch {...ICON} />, separator: true, items: search });
    }
    list.push({
      label: 'Transparent background',
      icon: <Grid2x2 {...ICON} />,
      separator: multi,
      items: TRANSPARENT_BG_OPTIONS.map((o) => ({ label: o.label, checked: bg === o.value, onSelect: () => setBg(o.value) })),
    });

    // Trash, last
    if (!t.rest && can('items:delete')) {
      const del = t.page ? undefined : 'Del';
      if (!trash)
        list.push({
          label: 'Move to Trash',
          icon: <Trash2 {...ICON} />,
          shortcut: del,
          danger: true,
          separator: true,
          onSelect: () => actions.trash(ids, t.onGone),
        });
      else
        list.push(
          {
            label: 'Restore from Trash',
            icon: <RotateCcw {...ICON} />,
            separator: true,
            onSelect: () => actions.restore(ids, t.onGone),
          },
          {
            label: 'Delete forever',
            icon: <X {...ICON} />,
            shortcut: del,
            danger: true,
            onSelect: () => actions.deleteForever(ids, t.onDeleted ?? t.onGone),
          },
        );
    }
    return list;
  };

  /** Open the menu from a contextmenu event. */
  const menu = (e: Pick<React.MouseEvent, 'preventDefault' | 'clientX' | 'clientY'>, t: Omit<ItemMenuTarget, 'at'>) => {
    e.preventDefault();
    setTarget({ ...t, at: { x: e.clientX, y: e.clientY } });
  };

  const element = (
    <>
      {target && (
        <ContextMenu
          label={target.selection && target.selection.length > 1 ? `${target.selection.length} items` : `Item ${target.item.id}`}
          header={menuHeader(target)}
          at={target.at}
          items={menuItems(target)}
          onClose={() => setTarget(null)}
        />
      )}
      {folderPick && (
        // The folder picker opens where the menu was.
        <span style={{ position: 'fixed', left: folderPick.at.x, top: folderPick.at.y, width: 0, height: 0 }}>
          <Popover open sheet={{ title: 'Add to folder', detail: plural(folderPick.ids.length, 'item') }} onOpenChange={(open) => !open && setFolderPick(null)} trigger={() => null}>
            {(close) => (
              <FolderPicker
                onPick={(f) => {
                  close();
                  const ids = folderPick.ids;
                  void run(async () => {
                    const added = await bulk.fileInto(f.id, ids);
                    toast(added ? `Added ${plural(added, 'item')} to ${f.name}` : `Already in ${f.name}`);
                  }, '');
                }}
              />
            )}
          </Popover>
        </span>
      )}
      {thumbFor !== null && <ThumbnailFor id={thumbFor} onClose={() => setThumbFor(null)} />}
    </>
  );
  return { menu, actions, element };
}
