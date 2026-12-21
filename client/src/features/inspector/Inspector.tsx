import { useQueryClient } from '@tanstack/react-query';
import { Inbox, LayoutGrid, Trash2 } from 'lucide-react';
import { FolderGlyph } from '@/features/folders/FolderGlyph';
import type { ReactNode } from 'react';
import { put } from '@/api/client';
import { qk, useCan } from '@/api/queries';
import type { Folder, Item } from '@/api/types';
import { ErrorBox, Spinner } from '@/components/ui';
import { EditableText } from '@/components/ui/EditableText';
import { formatBytes } from '@/lib/format';
import type { ListContext } from '@/features/items/listContext';
import type { ListItem } from '@/features/items/useItemSearch';
import { useItem } from '@/features/item/api';
import { ItemActions } from '@/features/item/ItemActions';
import { ItemDetails, ItemName } from '@/features/item/ItemDetails';
import { setDragOut } from '@/features/share/share';
import { thumbSrc } from '@/lib/media';
import { useItemsSummary } from './api';
import { InspectorPanel } from './InspectorPanel';
import { SelectionInspector } from './SelectionInspector';
import type { InspectorState } from './useInspector';

import s from './Inspector.module.css';

const size = (bytes: number) => (bytes > 0 ? formatBytes(bytes) : 'None');

export interface InspectorProps {
  /** The list: its title, full query and kind. */
  title: string;
  query: string;
  total: number | undefined;
  context: ListContext;
  description?: string | null;
  /** The folder this list shows, regular or smart. */
  folder?: Folder;
  /** Subfolders of that folder, and whether their items are shown too. */
  subfolderCount?: number;
  subfoldersIncluded?: boolean;
  /** The selected items that are loaded, in selection order. */
  selected: ListItem[];
  onOpen: (item: ListItem) => void;
  /** Drops the selection (after the items leave the list). */
  onClear: () => void;
  /** Docked or over the page, and its width. */
  state: InspectorState;
}

/** The right-hand panel of an item list: the list itself, one item, or several. */
export function Inspector(props: InspectorProps) {
  const { selected } = props;
  return (
    <InspectorPanel state={props.state}>
      {selected.length === 0 ? (
        <ListSummary {...props} />
      ) : selected.length === 1 ? (
        <OneItem key={selected[0]!.id} entry={selected[0]!} onOpen={props.onOpen} />
      ) : (
        <SelectionInspector items={selected} context={props.context} onClear={props.onClear} />
      )}
    </InspectorPanel>
  );
}

function kindOf({ context, folder }: InspectorProps): { label: string; icon: ReactNode } {
  if (folder) return { label: folder.kind === 'smart' ? 'Smart folder' : 'Folder', icon: <FolderGlyph folder={folder} size={20} defaultColor="currentColor" /> };
  if (context.kind === 'inbox') return { label: 'Inbox', icon: <Inbox size={20} aria-hidden /> };
  if (context.kind === 'trash') return { label: 'Trash', icon: <Trash2 size={20} aria-hidden /> };
  return { label: 'Items', icon: <LayoutGrid size={20} aria-hidden /> };
}

function ListSummary(props: InspectorProps) {
  const { title, query, total, folder, description, subfolderCount, subfoldersIncluded } = props;
  const qc = useQueryClient();
  const can = useCan();
  const summary = useItemsSummary(query);
  const kind = kindOf(props);
  const count = summary.data?.count ?? total;

  return (
    <div className={s.stack}>
      <div className={s.listHead}>
        <span className={s.listIcon}>{kind.icon}</span>
        <div className={s.listTitle}>
          <h2>{title}</h2>
          <span>
            {kind.label}
            {subfolderCount ? ` · ${subfolderCount} ${subfolderCount === 1 ? 'subfolder' : 'subfolders'}` : ''}
          </span>
        </div>
      </div>

      {folder ? (
        <EditableText
          label="Description"
          multiline
          value={folder.description ?? ''}
          placeholder="Add a description"
          disabled={!can('folders:edit')}
          onSave={async (next) => {
            await put(`/folder/${folder.id}`, { body: { version: folder.version, description: next || null } });
            await qc.invalidateQueries({ queryKey: qk.folders });
          }}
        />
      ) : (
        description && <p className={s.description}>{description}</p>
      )}

      <dl className={s.props}>
        <dt>Items</dt>
        <dd>{count === undefined ? '…' : count.toLocaleString('en-US')}</dd>
        <dt>Total size</dt>
        <dd>{summary.data ? size(summary.data.totalSize) : summary.isError ? '—' : '…'}</dd>
        {!!subfolderCount && (
          <>
            <dt>Subfolders</dt>
            <dd>{subfoldersIncluded ? 'Included' : 'Not included'}</dd>
          </>
        )}
      </dl>
    </div>
  );
}

/** One item in the list: loads it, then shows the same panel as the item page. */
function OneItem({ entry, onOpen }: { entry: ListItem; onOpen: (item: ListItem) => void }) {
  const item = useItem(entry.id);
  if (item.data) return <ItemInspector item={item.data} onOpen={() => onOpen(entry)} />;
  return (
    <div className={s.stack}>
      <div className={s.preview}>
        <img src={thumbSrc(entry.thumbnailUrl)} alt={`Item ${entry.id}`} draggable={false} />
      </div>
      {item.isError ? <ErrorBox error={item.error} /> : <Spinner />}
    </div>
  );
}

/**
 * The inspector for one item: its name and actions, then the details. In a
 * list a preview sits on top; the item page shows the image already, so it
 * leaves the preview out and adds the notes.
 */
export function ItemInspector({ item, onOpen, onDeleted, page = false }: { item: Item; onOpen?: () => void; onDeleted?: () => void; page?: boolean }) {
  const canEdit = useCan()('items:edit:tags');
  return (
    <div className={s.stack}>
      {!page && (
        <div className={s.preview} onDoubleClick={onOpen}>
          <img
            className="tile-edge"
            src={thumbSrc(item.thumbnailUrl)}
            alt={`Item ${item.id}`}
            draggable
            onDragStart={(e) => {
              setDragOut(e.dataTransfer, item);
              e.dataTransfer.effectAllowed = 'copy';
            }}
          />
        </div>
      )}
      <ItemName item={item} />
      <div className={s.actions}>
        <ItemActions item={item} canEdit={canEdit} onDeleted={onDeleted} />
      </div>
      <ItemDetails item={item} name={false} notes={page} />
    </div>
  );
}
