import { useQueryClient } from '@tanstack/react-query';
import { Archive, Copy, Crop, Download, FileImage, Folder, LayoutDashboard, Loader2, RotateCcw, Share2, Sparkles, Trash2, X } from 'lucide-react';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { useCan, useInfo } from '@/api/queries';
import type { Item } from '@/api/types';
import { cx, IconButton } from '@/components/ui';
import { Popover } from '@/components/ui/Popover';
import { Tooltip } from '@/components/ui/Tooltip';
import { autotag, clockText, useItemAutotag } from '@/features/autotag/api';
import { AddToBoard } from '@/features/boards/BoardPicker';
import { FolderPicker } from '@/features/folders/FolderPicker';
import { bulk, invalidateLibrary } from '@/features/items/bulk';
import { confirmDeleteForever, deleteForever, moveToTrash } from '@/features/items/trash';
import { copyImageWithToast } from '@/features/share/actions';
import { canCopy, canCopyImage, copyImageLabel, copyImageUnavailable, fileName } from '@/features/share/share';
import { canShareFiles, shareItems } from '@/features/share/shareOut';
import { artFormat } from '@/lib/artFiles';
import { useIsTouch } from '@/lib/device';
import { mediaUrl } from '@/lib/media';
import { itemKey } from './api';
import { ThumbnailDialog } from './ThumbnailDialog';
import s from './ItemPage.module.css';

/** Run a change to the item, then refresh it and the lists. */
export function useItemRun(item: Item) {
  const qc = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      const failed = await fn();
      if (typeof failed === 'number' && failed > 0) throw new Error('The change failed. Reload and try again.');
      await qc.invalidateQueries({ queryKey: itemKey(item.id) });
      invalidateLibrary(qc);
      after?.();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return { run, error, busy };
}

/** Which of the actions show: all of them as icons, or on a phone the main ones or the rest, with their names. */
export type ActionsPart = 'main' | 'rest';
const Part = createContext<ActionsPart | undefined>(undefined);

/** One action: an icon button named by its tooltip, or in a phone's sheet a button with its name on it. */
export function ActionButton({
  label,
  name = label,
  onClick,
  href,
  download,
  disabled,
  busy,
  danger,
  children,
}: {
  label: string;
  /** The short name on a phone, where `label` says more than fits. */
  name?: string;
  onClick?: (e: React.MouseEvent) => void;
  /** A link instead of a button, that saves the file as `download`. */
  href?: string;
  download?: string;
  disabled?: boolean;
  busy?: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  const part = useContext(Part);
  if (part) {
    const look = { className: cx(part === 'main' ? s.mainAction : s.restAction, danger && s.dangerIcon), 'aria-label': label === name ? undefined : label };
    const inside = (
      <>
        {children}
        <span>{name}</span>
      </>
    );
    return href ? (
      <a href={href} download={download} {...look}>
        {inside}
      </a>
    ) : (
      <button type="button" disabled={disabled} aria-busy={busy} onClick={onClick} {...look}>
        {inside}
      </button>
    );
  }
  return (
    <Tooltip label={label} align="right">
      {href ? (
        <a href={href} download={download} aria-label={label} className={s.iconLink}>
          {children}
        </a>
      ) : (
        <IconButton label={label} nativeTitle={false} onClick={onClick} disabled={disabled} aria-busy={busy} className={cx(danger && s.dangerIcon, busy && s.autotagPending)}>
          {children}
        </IconButton>
      )}
    </Tooltip>
  );
}

/**
 * Queues auto-tagging (tagger, then SauceNAO when it's on). Shift-click
 * runs the tagger only. While jobs wait, it spins and the tooltip says
 * where they are in the queue.
 */
function AutotagButton({ item, disabled }: { item: Item; disabled: boolean }) {
  const qc = useQueryClient();
  const pending = (item.autotag?.length ?? 0) > 0;
  const status = useItemAutotag(item.id, pending).data;
  const [error, setError] = useState<unknown>(null);
  const [sending, setSending] = useState(false);
  const saucenao = useInfo().data?.config.saucenaoEnabled;

  let label = saucenao ? 'Auto-tag (tagger and SauceNAO; Shift: tagger only)' : 'Auto-tag';
  if (pending) {
    const jobs = status?.jobs ?? [];
    const running = jobs.find((j) => j.status === 'running');
    const waiting = jobs.find((j) => j.status === 'queued');
    if (running) label = running.kind === 'saucenao' ? 'Looking up on SauceNAO' : 'Auto-tagging now';
    else if (waiting?.waiting && waiting.runAfter) label = `SauceNAO: waiting for ${waiting.waiting}, ${clockText(waiting.runAfter)}`;
    else if (waiting) label = waiting.ahead ? `Queued, ${waiting.ahead} ahead` : 'Queued, next up';
    else label = 'Queued';
  }
  const start = async (taggerOnly: boolean) => {
    setSending(true);
    setError(null);
    try {
      await autotag.item(item.id, taggerOnly ? ['tagger'] : undefined);
      await qc.invalidateQueries({ queryKey: itemKey(item.id) });
      qc.invalidateQueries({ queryKey: ['autotag'] });
    } catch (e) {
      setError(e);
    } finally {
      setSending(false);
    }
  };
  return (
    <>
      <ActionButton label={label} name={pending ? label : 'Auto-tag'} disabled={disabled || sending || pending} busy={pending} onClick={(e) => start(e.shiftKey)}>
        {pending ? <Loader2 size={15} aria-hidden className={s.spin} /> : <Sparkles size={15} aria-hidden />}
      </ActionButton>
      {error != null && (
        <span className={s.actionError} role="alert">
          {error instanceof Error ? error.message : String(error)}
        </span>
      )}
    </>
  );
}

/**
 * The item's actions as icon buttons: auto-tag,
 * copy, download, share, thumbnail, file, Trash. A phone's sheet asks for them
 * in two parts: `main` (which also files the item) and the `rest`.
 */
export function ItemActions({
  item,
  canEdit,
  onDeleted,
  part,
}: {
  item: Item;
  canEdit: boolean;
  part?: ActionsPart;
  /** After "Delete forever". */
  onDeleted?: () => void;
}) {
  const can = useCan();
  const canAutotag = can('items:autotag');
  const canThumbnail = can('items:edit:thumbnail');
  const [thumbOpen, setThumbOpen] = useState(false);
  const { run, error, busy } = useItemRun(item);
  const qc = useQueryClient();
  const closeThumb = useCallback(() => setThumbOpen(false), []);
  const download = fileName(item);
  const art = artFormat(item.mimeType);
  const touch = useIsTouch();
  const downloadLabel = touch ? 'Save to device' : art ? `Download ${art.badge}` : 'Download';
  const previewLabel = touch ? 'Save preview image to device' : 'Download preview image';
  const copyLabel = canCopyImage() ? `${copyImageLabel(item)} (Ctrl+C)` : copyImageUnavailable;
  const share = touch && canShareFiles() && (
    <ActionButton label="Share" onClick={() => shareItems([item])}>
      <Share2 size={part ? 21 : 15} strokeWidth={part ? 1.8 : undefined} aria-hidden />
    </ActionButton>
  );
  const icon = { size: part === 'main' ? 21 : 15, strokeWidth: part === 'main' ? 1.8 : undefined, 'aria-hidden': true } as const;
  const main = part !== 'rest';
  const rest = part !== 'main';
  return (
    <Part value={part}>
      {rest && canAutotag && !item.trashedTime && <AutotagButton item={item} disabled={busy} />}
      {rest && (
        <ActionButton label={part ? copyImageLabel(item) : copyLabel} disabled={!canCopy(item)} onClick={() => copyImageWithToast(item)}>
          <Copy {...icon} />
        </ActionButton>
      )}
      {part === 'main' && !item.trashedTime && <FilingActions item={item} />}
      {part === 'main' && share}
      {main && (
        <ActionButton label={downloadLabel} name="Save" href={mediaUrl(item.contentUrl)} download={download}>
          <Download {...icon} />
        </ActionButton>
      )}
      {rest && art && item.previewUrl && (
        <ActionButton label={previewLabel} name="Save preview" href={mediaUrl(item.previewUrl)} download={`${download.replace(/\.[^.]+$/, '')}.png`}>
          <FileImage {...icon} />
        </ActionButton>
      )}
      {!part && share}
      {rest && canThumbnail && !item.trashedTime && (
        <ActionButton label="Thumbnail" onClick={() => setThumbOpen(true)}>
          <Crop {...icon} />
        </ActionButton>
      )}
      {thumbOpen && <ThumbnailDialog item={item} onClose={closeThumb} />}
      {rest && canEdit && item.inbox && !item.trashedTime && (
        <ActionButton label="Mark as filed" disabled={busy} onClick={() => run(() => bulk.markFiled([item.id]))}>
          <Archive {...icon} />
        </ActionButton>
      )}
      {main && canEdit && !item.trashedTime && (
        <ActionButton label="Move to Trash" name="Trash" danger disabled={busy} onClick={() => run(() => moveToTrash(qc, [item.id]))}>
          <Trash2 {...icon} />
        </ActionButton>
      )}
      {main && canEdit && item.trashedTime && (
        <>
          <ActionButton label="Restore from Trash" name="Restore" disabled={busy} onClick={() => run(() => bulk.restore([item.id]))}>
            <RotateCcw {...icon} />
          </ActionButton>
          <ActionButton
            label="Delete forever"
            name="Delete"
            danger
            disabled={busy}
            onClick={() => {
              if (confirmDeleteForever(1)) run(() => deleteForever(qc, [item.id]), onDeleted);
            }}
          >
            <X {...icon} />
          </ActionButton>
        </>
      )}
      {error != null && (
        <span className={s.actionError} role="alert">
          {error instanceof Error ? error.message : String(error)}
        </span>
      )}
    </Part>
  );
}

/** Add to folder and Add to board, first among a phone's main actions. */
function FilingActions({ item }: { item: Item }) {
  const can = useCan();
  const { run, error } = useItemRun(item);
  const folderIds = new Set(item.folders.map((f) => f.id));
  return (
    <>
      {can('items:edit:folders') && (
        <Popover
          className={s.mainSlot}
          sheet={{ title: 'Folders', detail: 'Tap to add the item or take it out' }}
          trigger={({ toggle }) => (
            <ActionButton label="Add to folder" name="Folder" onClick={toggle}>
              <Folder size={21} strokeWidth={1.8} aria-hidden />
            </ActionButton>
          )}
        >
          {(close) => (
            <FolderPicker
              checked={folderIds}
              onPick={(f) => {
                close();
                void run(() => (folderIds.has(f.id) ? bulk.removeFromFolder(f.id, [item.id]) : bulk.addToFolder(f.id, [item.id])));
              }}
            />
          )}
        </Popover>
      )}
      {can('boards:edit') && can('boards:list') && (
        <AddToBoard
          ids={[item.id]}
          className={s.mainSlot}
          sheet={{ title: 'Add to board' }}
          trigger={({ toggle }) => (
            <ActionButton label="Add to board" name="Board" onClick={toggle}>
              <LayoutDashboard size={21} strokeWidth={1.8} aria-hidden />
            </ActionButton>
          )}
        />
      )}
      {error != null && (
        <span className={s.actionError} role="alert">
          {error instanceof Error ? error.message : String(error)}
        </span>
      )}
    </>
  );
}
