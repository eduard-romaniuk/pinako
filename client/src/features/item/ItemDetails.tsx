import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight, LayoutDashboard, Plus, X } from 'lucide-react';
import { Fragment, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useCan } from '@/api/queries';
import type { Item, TagType } from '@/api/types';
import { cx, ErrorBox, MiddleEllipsis } from '@/components/ui';
import { EditableText } from '@/components/ui/EditableText';
import { Popover } from '@/components/ui/Popover';
import { FolderGlyph } from '@/features/folders/FolderGlyph';
import { AddToBoardButton } from '@/features/boards/BoardPicker';
import { FolderPicker } from '@/features/folders/FolderPicker';
import { NotesSection } from '@/features/notes/NotesSection';
import { PaletteExport } from '@/features/palette/PaletteExport';
import { PaletteStrip } from '@/features/palette/PaletteStrip';
import { bulk, invalidateLibrary } from '@/features/items/bulk';
import { useTagCategories } from '@/features/search/FiltersPanel';
import { extOf } from '@/features/share/share';
import { TagInput } from '@/features/tags/TagInput';
import { artFormat } from '@/lib/artFiles';
import { isTouch } from '@/lib/device';
import { formatBytes, formatDate } from '@/lib/format';
import { usePrefGroupGeneral } from '@/lib/prefs';
import { useAccountPref } from '@/lib/accountPrefs';
import type { ItemChanges } from './api';
import { useItemRun } from './ItemActions';
import { SourceList } from './SourceList';
import { namedCategories } from './tagGroups';
import { TagSections } from './TagSections';
import { useSaveItem } from './useSaveItem';
import s from './ItemPage.module.css';

/** The id of the tag field, so the item page's E key can focus it. */
export const TAG_INPUT_ID = 'item-tag-input';

/**
 * Focuses the inspector's tag field (one item or a selection) once it is on
 * screen: the inspector may just have opened or still be loading.
 */
export function focusTagInput(tries = 30) {
  requestAnimationFrame(() => {
    const field = document.getElementById(TAG_INPUT_ID);
    if (!field) {
      if (tries > 0) focusTagInput(tries - 1);
      return;
    }
    // On touch the keyboard takes the lower half, so the field goes to the top.
    field.scrollIntoView({ block: isTouch() ? 'start' : 'nearest' });
    field.focus();
  });
}

/** The item's download name without its extension. */
export const downloadBase = (item: Item) => item.downloadName?.replace(/\.[^.]+$/, '') ?? `pinako_${item.id}`;

/** Text with bare URLs made clickable. */
function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 ? (
          <a key={i} href={part} target="_blank" rel="noreferrer noopener">
            {part}
          </a>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

/**
 * A section that collapses when its heading is clicked. Whether it is open
 * is remembered per browser, for the inspector and the item page alike.
 */
export function Section({ id, title, defaultOpen = true, extra, children }: { id: string; title: string; defaultOpen?: boolean; extra?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useAccountPref<boolean>(`pref.section.${id}`, defaultOpen);
  return (
    <section className={s.section}>
      <div className={s.sectionHead}>
        <button type="button" className={s.sectionToggle} aria-expanded={open} onClick={() => setOpen(!open)}>
          <ChevronRight size={13} aria-hidden className={cx(s.chevron, open && s.chevronOpen)} />
          <span className="section-label">{title}</span>
        </button>
        {open && extra}
      </div>
      {open && <div className={s.sectionBody}>{children}</div>}
    </section>
  );
}

/** The item's name, edited in place; without one, the download name shows greyed out. */
export function ItemName({ item, readOnly = false }: { item: Item; readOnly?: boolean }) {
  const can = useCan();
  const save = useSaveItem(item);
  const generated = downloadBase(item);
  if (readOnly || !can('items:edit:name'))
    return (
      <h2 className={cx(s.name, !item.name && s.nameGenerated)}>
        <MiddleEllipsis text={item.name || generated} />
      </h2>
    );
  return (
    <EditableText
      label="Name"
      value={item.name ?? ''}
      placeholder={generated}
      oneLine
      className={cx(s.name, !item.name && s.nameGenerated)}
      onSave={(next) => save({ name: next })}
    />
  );
}

/**
 * The details shared by the inspector and the item page: the name, then
 * colours (right under the actions), folders, boards, description, notes (item page only), sources
 * and properties, each collapsible and edited in place. Tags come last:
 * the auto-tagger can make them very long.
 */
export function ItemDetails({ item, name = true, notes = false }: { item: Item; name?: boolean; notes?: boolean }) {
  const can = useCan();
  const qc = useQueryClient();
  const save = useSaveItem(item);
  const { run, error: folderError } = useItemRun(item);
  const categories = useTagCategories().data ?? [];
  const [groupGeneral] = usePrefGroupGeneral();
  const [tagError, setTagError] = useState<unknown>(null);

  const canTags = can('items:edit:tags');
  const canFolders = can('items:edit:folders');
  const canListBoards = can('boards:list');
  const canBoards = can('boards:edit') && canListBoards;
  const boards = item.boards ?? [];
  const folderIds = new Set(item.folders.map((f) => f.id));
  const types = new Map<string, TagType>(item.tags.map((t) => [t.names[0]!.toLowerCase(), t.type]));

  const saveTags = async (change: (current: Item) => ItemChanges) => {
    setTagError(null);
    try {
      await save(change);
    } catch (e) {
      setTagError(e);
    }
  };
  const names = (p: Item) => p.tags.map((t) => t.names[0]!);
  const removeTags = (gone: string[]) => saveTags((p) => ({ tags: names(p).filter((n) => !gone.includes(n)) }));
  const confirmTags = (kept: string[]) => saveTags((p) => ({ confirmTags: names(p).filter((n) => kept.includes(n)) }));
  // Creating a new tag and looking up implied ones take a moment; the user may
  // have moved on to another item by then.
  const shownId = useRef(item.id);
  shownId.current = item.id;
  const addTags = async (added: string[]) => {
    if (shownId.current !== item.id) {
      await bulk.editTags([item.id], added, []).catch(setTagError);
      invalidateLibrary(qc);
      return;
    }
    await saveTags((p) => {
      const have = new Set(names(p).map((n) => n.toLowerCase()));
      const fresh = added.filter((n) => !have.has(n.toLowerCase()));
      return fresh.length ? { tags: [...names(p), ...fresh] } : {};
    });
  };

  return (
    <div className={s.detailsStack}>
      {name && <ItemName item={item} />}

      {!!item.colors?.length && (
        <Section id="colours" title="Colours" extra={<PaletteExport colors={item.colors.map((c) => c.color)} baseName={downloadBase(item)} />}>
          <PaletteStrip item={item} />
        </Section>
      )}

      <Section id="folders" title="Folders">
        <div className={s.folderChips}>
          {item.inbox && (
            <span className={s.inboxChip}>
              <Link to="/inbox">Inbox</Link>
              {canFolders && (
                <button type="button" aria-label="Remove from Inbox" title="Remove from Inbox" onClick={() => run(() => bulk.markFiled([item.id]))}>
                  <X size={11} aria-hidden />
                </button>
              )}
            </span>
          )}
          {item.folders.map((f) => (
            <span key={f.id} className={s.folderChip}>
              <Link to={`/folder/${f.id}`}>
                <FolderGlyph folder={f} size={12} />
                {f.name}
              </Link>
              {canFolders && (
                <button type="button" aria-label={`Remove from ${f.name}`} onClick={() => run(() => bulk.removeFromFolder(f.id, [item.id]))}>
                  <X size={11} aria-hidden />
                </button>
              )}
            </span>
          ))}
          {canFolders && (
            <Popover
              align="right"
              trigger={({ toggle, open }) => (
                <button type="button" className={s.addChip} onClick={toggle} aria-expanded={open}>
                  <Plus size={12} aria-hidden /> Add
                </button>
              )}
            >
              {(close) => (
                <FolderPicker
                  checked={folderIds}
                  onPick={(f) => {
                    close();
                    run(() => (folderIds.has(f.id) ? bulk.removeFromFolder(f.id, [item.id]) : bulk.addToFolder(f.id, [item.id])));
                  }}
                />
              )}
            </Popover>
          )}
          {!canFolders && !item.folders.length && !item.inbox && <span className={s.hint}>Not in any folder</span>}
        </div>
        {folderError != null && <ErrorBox error={folderError} />}
      </Section>

      {canListBoards && (boards.length > 0 || canBoards) && (
        <Section id="boards" title="Boards">
          <div className={s.folderChips}>
            {boards.map((b) => (
              <span key={b.id} className={s.folderChip}>
                <Link to={`/board/${b.id}`}>
                  <LayoutDashboard size={12} aria-hidden />
                  {b.name}
                </Link>
              </span>
            ))}
            {canBoards && <AddToBoardButton ids={[item.id]} className={s.addChip} label={boards.length ? 'Add' : 'Add to board'} />}
          </div>
        </Section>
      )}

      <Section id="description" title="Description">
        <EditableText
          label="Description"
          multiline
          value={item.description ?? ''}
          display={<Linkified text={item.description ?? ''} />}
          placeholder="Add a description"
          disabled={!can('items:edit:description')}
          onSave={(next) => save({ description: next || null })}
        />
        {!item.description && !can('items:edit:description') && <span className={s.hint}>No description</span>}
      </Section>

      {notes && <NotesSection item={item} />}

      <Section id="source" title={`Source${item.sources.length ? ` · ${item.sources.length}` : ''}`}>
        <SourceList key={item.id} item={item} />
      </Section>

      <Section id="properties" title="Properties">
        <dl className={s.info}>
          <dt>Dimensions</dt>
          <dd>
            {item.canvasWidth} × {item.canvasHeight}
          </dd>
          {!!item.fileSize && (
            <>
              <dt>File size</dt>
              <dd>{formatBytes(item.fileSize)}</dd>
            </>
          )}
          <dt>Format</dt>
          <dd>
            {artFormat(item.mimeType)?.name ?? extOf(item.mimeType).toUpperCase()}
            {item.type === 'animation' ? ' · animated' : ''}
          </dd>
          {artFormat(item.mimeType) && (
            <>
              <dt>Preview</dt>
              <dd>{item.previewUrl ? 'Flattened image from the file' : 'None'}</dd>
            </>
          )}
          <dt>Added</dt>
          <dd>
            {formatDate(item.creationTime)}
            {item.user ? ` by ${item.user.name}` : ''}
          </dd>
          {item.lastEditTime && (
            <>
              <dt>Edited</dt>
              <dd>{formatDate(item.lastEditTime)}</dd>
            </>
          )}
          <dt>Item</dt>
          <dd>#{item.id}</dd>
          {item.trashedTime && (
            <>
              <dt>Trash</dt>
              <dd>since {formatDate(item.trashedTime)}</dd>
            </>
          )}
        </dl>
      </Section>

      <Section id="tags" title={`Tags${item.tags.length ? ` · ${item.tags.length}` : ''}`}>
        {canTags && (
          <TagInput
            label="Add tags"
            placeholder="Add a tag…"
            value={[]}
            onChange={addTags}
            types={types}
            inputId={TAG_INPUT_ID}
            implications="client"
            newTags={{ categories: namedCategories(categories).map((c) => c.name), onError: setTagError }}
          />
        )}
        {tagError != null && <ErrorBox error={tagError} />}
        <TagSections
          tags={item.tags}
          categories={categories}
          groupGeneralTags={groupGeneral}
          onConfirm={canTags ? confirmTags : undefined}
          onReject={canTags ? removeTags : undefined}
          onRemove={canTags ? (name) => removeTags([name]) : undefined}
        />
      </Section>
    </div>
  );
}
