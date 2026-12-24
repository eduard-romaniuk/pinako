import { useQueryClient } from '@tanstack/react-query';
import { Archive, FileArchive, FolderMinus, Plus, RotateCcw, Sparkles, Timer, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useCan } from '@/api/queries';
import type { ItemTag, TagType } from '@/api/types';
import { cx, ErrorBox, IconButton, Spinner } from '@/components/ui';
import { Popover } from '@/components/ui/Popover';
import { Tooltip } from '@/components/ui/Tooltip';
import { FolderGlyph } from '@/features/folders/FolderGlyph';
import { autotag } from '@/features/autotag/api';
import { useZipDownload } from '@/features/downloads/useZipDownload';
import { AddToBoardButton } from '@/features/boards/BoardPicker';
import { FolderPicker } from '@/features/folders/FolderPicker';
import { Section, TAG_INPUT_ID } from '@/features/item/ItemDetails';
import { namedCategories } from '@/features/item/tagGroups';
import { TagSections } from '@/features/item/TagSections';
import ps from '@/features/item/ItemPage.module.css';
import { bulk, invalidateLibrary } from '@/features/items/bulk';
import type { ListContext } from '@/features/items/listContext';
import type { ListItem } from '@/features/items/useItemSearch';
import { useTagCategories } from '@/features/search/FiltersPanel';
import { practiceHref } from '@/features/practice/source';
import { TagInput } from '@/features/tags/TagInput';
import { confirmDeleteForever, deleteForever, moveToTrash } from '@/features/items/trash';
import { useIsTouch } from '@/lib/device';
import { formatBytes, formatDate, plural } from '@/lib/format';
import { thumbSrc } from '@/lib/media';
import { usePrefGroupGeneral } from '@/lib/prefs';
import { useSelectionSummary } from './api';
import s from './Inspector.module.css';

/** The zip limit (`downloads.max_zip_items`); the summary has the same limit. */
const MAX_ITEMS = 5000;

function Action({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: ReactNode }) {
  return (
    <Tooltip label={label} align="right">
      <IconButton label={label} nativeTitle={false} onClick={onClick} disabled={disabled} className={cx(danger && ps.dangerIcon)}>
        {children}
      </IconButton>
    </Tooltip>
  );
}


/**
 * Several selected items: a pile of thumbnails, actions on all of them,
 * their tags and folders (dimmed with n/N where only some have one) and
 * what they add up to.
 */
export function SelectionInspector({ items, context, onClear }: { items: ListItem[]; context: ListContext; onClear: () => void }) {
  const qc = useQueryClient();
  const can = useCan();
  const ids = useMemo(() => items.map((p) => p.id), [items]);
  const n = ids.length;
  const tooMany = n > MAX_ITEMS;
  const summary = useSelectionSummary(tooMany ? [] : ids);
  const data = summary.data;
  // While a new selection loads, the last answer stays; its own count keeps the n/N badges right.
  const total = data?.count ?? n;
  const categories = useTagCategories().data ?? [];
  const [groupGeneral] = usePrefGroupGeneral();
  const zip = useZipDownload();
  const touch = useIsTouch();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(t);
  }, [notice]);

  /** Run a change to all of them; `clear` drops the selection afterwards (the items leave the list). */
  const run = async (label: string, job: () => Promise<number>, clear = false) => {
    setBusy(label);
    setError(null);
    try {
      const failed = await job();
      if (failed) setError(new Error(`${plural(failed, 'item')} of ${n} could not be changed.`));
      else if (clear) onClear();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
      invalidateLibrary(qc);
    }
  };

  const trash = context.kind === 'trash';
  const canTags = can('items:edit:tags');
  const canFolders = can('items:edit:folders');
  const canBoards = can('boards:edit') && can('boards:list');
  const inboxCount = data?.inbox ?? items.filter((p) => p.inbox).length;

  const tags: ItemTag[] = (data?.tags ?? []).map((t) => ({
    ...t,
    source: 'manual',
    confirmed: t.unconfirmed === 0,
    confidence: null,
  }));
  const counts = new Map((data?.tags ?? []).map((t) => [t.names[0]!, t.count]));
  const types = new Map<string, TagType>(tags.map((t) => [t.names[0]!.toLowerCase(), t.type]));
  const editTags = (add: string[], remove: string[]) => run(add.length ? 'Adding tags' : 'Removing tags', () => bulk.editTags(ids, add, remove));
  const folderIds = new Set((data?.folders ?? []).filter((f) => f.count === total).map((f) => f.id));

  const firstDay = data?.firstTime && formatDate(data.firstTime);
  const lastDay = data?.lastTime && formatDate(data.lastTime);

  return (
    <div className={s.stack}>
      <div className={s.pile} aria-hidden>
        {items.slice(0, 3).map((p, i) => (
          <img
            key={p.id}
            src={thumbSrc(p.thumbnailUrl)}
            alt=""
            draggable={false}
            className={s.pileCard}
            style={{ transform: `rotate(${[-7, 6, 0][i]}deg)`, zIndex: i }}
          />
        ))}
      </div>
      <div className={s.pileText}>
        <strong>{plural(n, 'item')} selected</strong>
        <span>{data ? `${formatBytes(data.totalSize)} in total` : tooMany ? `More than ${MAX_ITEMS.toLocaleString('en-US')}` : '…'}</span>
      </div>

      <div className={s.actions} role="toolbar" aria-label="Selected items">
        <Action
          label={tooMany ? `Zips hold at most ${MAX_ITEMS.toLocaleString('en-US')} items` : touch ? 'Save to device (zip)' : 'Download zip'}
          disabled={tooMany || zip.busy}
          onClick={() => zip.download({ items: ids, name: `pinako-${n}-items` })}
        >
          <FileArchive size={15} aria-hidden />
        </Action>
        {!trash && can('practice:use') && (
          <Action label="Start drawing practice…" onClick={() => navigate(practiceHref({ kind: 'items', ids }))}>
            <Timer size={15} aria-hidden />
          </Action>
        )}
        {!trash && can('items:autotag') && (
          <Action
            label="Auto-tag"
            disabled={!!busy}
            onClick={() =>
              run('Queueing', async () => {
                const res = await autotag.items(ids);
                setNotice(`Queued ${plural(res.items, 'item')} for auto-tagging.`);
                qc.invalidateQueries({ queryKey: ['autotag'] });
                return 0;
              })
            }
          >
            <Sparkles size={15} aria-hidden />
          </Action>
        )}
        {!trash && canFolders && inboxCount > 0 && (
          <Action label="Mark as filed" disabled={!!busy} onClick={() => run('Filing', () => bulk.markFiled(ids), context.kind === 'inbox')}>
            <Archive size={15} aria-hidden />
          </Action>
        )}
        {context.kind === 'folder' && canFolders && (
          <Action
            label="Remove from this folder"
            disabled={!!busy}
            onClick={() =>
              run('Removing', async () => {
                const removed = await bulk.removeFromFolder(context.folderId, ids);
                const skipped = n - removed;
                // Items only in subfolders stay; keep the selection so the note makes sense.
                if (context.subfolders && skipped > 0)
                  setNotice(`${plural(skipped, 'item')} of ${n} ${skipped === 1 ? 'is' : 'are'} only in subfolders, so ${skipped === 1 ? 'it stays' : 'they stay'}.`);
                else onClear();
                return 0;
              })
            }
          >
            <FolderMinus size={15} aria-hidden />
          </Action>
        )}
        {!trash && can('items:delete') && (
          <Action label="Move to Trash" danger disabled={!!busy} onClick={() => run('Moving to Trash', () => moveToTrash(qc, ids), true)}>
            <Trash2 size={15} aria-hidden />
          </Action>
        )}
        {trash && can('items:delete') && (
          <>
            <Action label="Restore from Trash" disabled={!!busy} onClick={() => run('Restoring', () => bulk.restore(ids), true)}>
              <RotateCcw size={15} aria-hidden />
            </Action>
            <Action
              label="Delete forever"
              danger
              disabled={!!busy}
              onClick={() => confirmDeleteForever(n) && run('Deleting', () => deleteForever(qc, ids), true)}
            >
              <X size={15} aria-hidden />
            </Action>
          </>
        )}
        {(busy || zip.busy) && <span className={s.status}>{busy ?? 'Preparing zip'}…</span>}
      </div>
      {notice && !busy && (
        <p className={s.notice} role="status">
          {notice}
        </p>
      )}
      {error != null && <ErrorBox error={error} />}

      {tooMany ? null : !data ? (
        summary.isError ? <ErrorBox error={summary.error} /> : <Spinner />
      ) : (
        <div className={ps.detailsStack}>
          <Section id="folders" title="Folders">
            <div className={ps.folderChips}>
              {inboxCount > 0 && (
                <span className={cx(ps.inboxChip, inboxCount < total && s.partialChip)}>
                  Inbox{inboxCount < total && <span className={s.chipBadge}>{inboxCount}/{total}</span>}
                  {!trash && canFolders && (
                    <button type="button" aria-label="Remove all from Inbox" title="Remove all from Inbox" onClick={() => run('Filing', () => bulk.markFiled(ids), context.kind === 'inbox')}>
                      <X size={11} aria-hidden />
                    </button>
                  )}
                </span>
              )}
              {data.folders.map((f) => (
                <span key={f.id} className={cx(ps.folderChip, f.count < total && s.partialChip)} title={f.count < total ? `${f.count} of ${total} items are in ${f.name}` : undefined}>
                  <FolderGlyph folder={f} size={12} />
                  <span>{f.name}</span>
                  {f.count < total && <span className={s.chipBadge}>{f.count}/{total}</span>}
                  {canFolders && f.count < total && (
                    <button type="button" aria-label={`Add all to ${f.name}`} title="Add the rest" onClick={() => run('Filing', () => bulk.addToFolder(f.id, ids))}>
                      <Plus size={11} aria-hidden />
                    </button>
                  )}
                  {canFolders && (
                    <button type="button" aria-label={`Remove all from ${f.name}`} title="Remove all from this folder" onClick={() => run('Removing', () => bulk.removeFromFolder(f.id, ids).then(() => 0))}>
                      <X size={11} aria-hidden />
                    </button>
                  )}
                </span>
              ))}
              {canFolders && (
                <Popover
                  align="right"
                  trigger={({ toggle, open }) => (
                    <button type="button" className={ps.addChip} onClick={toggle} aria-expanded={open}>
                      <Plus size={12} aria-hidden /> Add
                    </button>
                  )}
                >
                  {(close) => (
                    <FolderPicker
                      checked={folderIds}
                      onPick={(f) => {
                        close();
                        run(`Filing in ${f.name}`, () => bulk.addToFolder(f.id, ids));
                      }}
                    />
                  )}
                </Popover>
              )}
              {!canFolders && !data.folders.length && !inboxCount && <span className={ps.hint}>Not in any folder</span>}
            </div>
          </Section>

          {canBoards && (
            <Section id="boards" title="Boards">
              <div className={ps.folderChips}>
                <AddToBoardButton ids={ids} className={ps.addChip} />
              </div>
            </Section>
          )}

          <Section id="properties" title="Properties">
            <dl className={ps.info}>
              <dt>Items</dt>
              <dd>{n.toLocaleString('en-US')}</dd>
              <dt>Total size</dt>
              <dd>{formatBytes(data.totalSize)}</dd>
              <dt>Types</dt>
              <dd>
                {Object.entries(data.types)
                  .map(([type, count]) => `${count} ${type.toUpperCase()}`)
                  .join(', ')}
                {data.animated ? ` · ${data.animated} animated` : ''}
              </dd>
              {firstDay && (
                <>
                  <dt>Added</dt>
                  <dd>{firstDay === lastDay ? firstDay : `${firstDay} – ${lastDay}`}</dd>
                </>
              )}
            </dl>
          </Section>

          <Section id="tags" title={`Tags${tags.length ? ` · ${tags.length}` : ''}`}>
            {canTags && (
              <>
                <TagInput
                  inputId={TAG_INPUT_ID}
                  label="Add tags to all"
                  placeholder={`Add a tag to all ${n}…`}
                  value={[]}
                  onChange={(added) => editTags(added, [])}
                  types={types}
                  implications="server"
                  newTags={{ categories: namedCategories(categories).map((c) => c.name), onError: setError }}
                />
              </>
            )}
            <TagSections
              tags={tags}
              categories={categories}
              groupGeneralTags={groupGeneral}
              counts={counts}
              total={total}
              onRemove={canTags ? (name) => editTags([], [name]) : undefined}
              onAddToRest={canTags ? (name) => editTags([name], []) : undefined}
            />
          </Section>
        </div>
      )}
    </div>
  );
}
