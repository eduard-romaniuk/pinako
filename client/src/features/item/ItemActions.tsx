import { useQueryClient } from '@tanstack/react-query';
import { Archive, Copy, Crop, Download, FileImage, Loader2, RotateCcw, Share2, Sparkles, Trash2, X } from 'lucide-react';
import { useCallback, useState, type ReactNode } from 'react';
import { useCan, useInfo } from '@/api/queries';
import type { Item } from '@/api/types';
import { cx, IconButton } from '@/components/ui';
import { Tooltip } from '@/components/ui/Tooltip';
import { autotag, clockText, useItemAutotag } from '@/features/autotag/api';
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

function ActionButton({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <Tooltip label={label} align="right">
      <IconButton label={label} nativeTitle={false} onClick={onClick} disabled={disabled} className={cx(danger && s.dangerIcon)}>
        {children}
      </IconButton>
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
      <Tooltip label={label} align="right">
        <IconButton
          label={label}
          nativeTitle={false}
          disabled={disabled || sending || pending}
          aria-busy={pending}
          className={cx(pending && s.autotagPending)}
          onClick={(e) => start(e.shiftKey)}
        >
          {pending ? <Loader2 size={15} aria-hidden className={s.spin} /> : <Sparkles size={15} aria-hidden />}
        </IconButton>
      </Tooltip>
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
 * copy, download, share, thumbnail, file, Trash.
 */
export function ItemActions({
  item,
  canEdit,
  onDeleted,
}: {
  item: Item;
  canEdit: boolean;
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
  return (
    <>
      {canAutotag && !item.trashedTime && <AutotagButton item={item} disabled={busy} />}
      <Tooltip label={copyLabel} align="right">
        <IconButton label={copyImageLabel(item)} nativeTitle={false} disabled={!canCopy(item)} onClick={() => copyImageWithToast(item)}>
          <Copy size={15} aria-hidden />
        </IconButton>
      </Tooltip>
      <Tooltip label={downloadLabel} align="right">
        <a href={mediaUrl(item.contentUrl)} download={download} aria-label={downloadLabel} className={s.iconLink}>
          <Download size={15} aria-hidden />
        </a>
      </Tooltip>
      {art && item.previewUrl && (
        <Tooltip label={previewLabel} align="right">
          <a href={mediaUrl(item.previewUrl)} download={`${download.replace(/\.[^.]+$/, '')}.png`} aria-label={previewLabel} className={s.iconLink}>
            <FileImage size={15} aria-hidden />
          </a>
        </Tooltip>
      )}
      {touch && canShareFiles() && (
        <ActionButton label="Share" onClick={() => shareItems([item])}>
          <Share2 size={15} aria-hidden />
        </ActionButton>
      )}
      {canThumbnail && !item.trashedTime && (
        <ActionButton label="Thumbnail" onClick={() => setThumbOpen(true)}>
          <Crop size={15} aria-hidden />
        </ActionButton>
      )}
      {thumbOpen && <ThumbnailDialog item={item} onClose={closeThumb} />}
      {canEdit && item.inbox && !item.trashedTime && (
        <ActionButton label="Mark as filed" disabled={busy} onClick={() => run(() => bulk.markFiled([item.id]))}>
          <Archive size={15} aria-hidden />
        </ActionButton>
      )}
      {canEdit && !item.trashedTime && (
        <ActionButton label="Move to Trash" danger disabled={busy} onClick={() => run(() => moveToTrash(qc, [item.id]))}>
          <Trash2 size={15} aria-hidden />
        </ActionButton>
      )}
      {canEdit && item.trashedTime && (
        <>
          <ActionButton label="Restore from Trash" disabled={busy} onClick={() => run(() => bulk.restore([item.id]))}>
            <RotateCcw size={15} aria-hidden />
          </ActionButton>
          <ActionButton
            label="Delete forever"
            danger
            disabled={busy}
            onClick={() => {
              if (confirmDeleteForever(1)) run(() => deleteForever(qc, [item.id]), onDeleted);
            }}
          >
            <X size={15} aria-hidden />
          </ActionButton>
        </>
      )}
      {error != null && (
        <span className={s.actionError} role="alert">
          {error instanceof Error ? error.message : String(error)}
        </span>
      )}
    </>
  );
}
