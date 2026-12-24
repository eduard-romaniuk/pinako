import { useQueryClient } from '@tanstack/react-query';
import { put } from '@/api/client';
import { qk } from '@/api/queries';
import { parseInput } from '@/features/search/query';
import { useParams } from 'react-router';
import { useCan, useItemCount } from '@/api/queries';
import { useFolders } from '@/api/queries';
import { Button } from '@/components/ui';
import { bulk, invalidateLibrary } from '@/features/items/bulk';
import { PhoneBar } from '@/components/ui/PhoneBar';
import { MissingState } from '@/components/ui';
import { ItemListPage, SORTS } from '@/features/items/ItemListPage';
import { splitSort } from '@/features/items/sort';
import { InFolderSection, useFolderContents } from '@/features/folders/InFolderSection';
import { folderCountsLabel } from '@/features/folders/inFolder';
import { usePrefIncludeSubfolders } from '@/lib/prefs';

export function AllItemsPage() {
  return <ItemListPage title="All items" />;
}

export function InboxPage() {
  return <ItemListPage title="Inbox" baseQuery="special:inbox" context={{ kind: 'inbox' }} />;
}

export function ReviewPage() {
  return (
    <ItemListPage
      title="Needs review"
      baseQuery="special:unconfirmed"
    />
  );
}

function EmptyTrashButton() {
  const qc = useQueryClient();
  const can = useCan();
  const count = useItemCount('special:trash').data ?? 0;
  if (!can('items:delete') || count === 0) return null;
  return (
    <Button
      variant="danger"
      size="sm"
      onClick={async () => {
        if (!window.confirm(`Delete all ${count} items in the Trash for good? This can't be undone.`)) return;
        await bulk.emptyTrash();
        invalidateLibrary(qc);
      }}
    >
      Empty Trash
    </Button>
  );
}

export function TrashPage() {
  return (
    <ItemListPage
      title="Trash"
      context={{ kind: 'trash' }}
      baseQuery="special:trash"
      sorts={[{ value: 'sort:trashed-date', label: 'Date trashed' }, ...SORTS]}
      ownSort="sort:trashed-date"
      emptyText="The Trash is empty."
      headExtra={<EmptyTrashButton />}
    />
  );
}

export function FolderPage() {
  const id = Number(useParams().id);
  const qc = useQueryClient();
  const can = useCan();
  const folders = useFolders();
  const folder = folders.data?.find((f) => f.id === id);
  const [includeSubfolders, setIncludeSubfolders] = usePrefIncludeSubfolders();
  const contents = useFolderContents(id);
  if (folders.isPending) return null;
  if (!folder)
    return (
      <>
        <PhoneBar title="Folder" />
        <MissingState title="Folder not found">It may have been deleted.</MissingState>
      </>
    );
  if (folder.kind === 'smart') {
    const parsed = parseInput(folder.query ?? '');
    const sort = parsed.sort ?? '';
    const field = splitSort(sort).field;
    const sorts = !SORTS.some((o) => o.value === field) ? [{ value: field, label: field.slice(5) }, ...SORTS] : SORTS;
    return (
      <ItemListPage
        key={id}
        title={folder.name}
        description={folder.description}
        folder={folder}
        sorts={sorts}
        ownSort={parsed.sort || undefined}
        visitSort
        saved={{
          tokens: parsed.tokens,
          onUpdate: can('folders:edit')
            ? async (tokens, nextSort) => {
                await put(`/folder/${id}`, { body: { version: folder.version, query: [...tokens, nextSort].filter(Boolean).join(' ') } });
                await qc.invalidateQueries({ queryKey: qk.folders });
              }
            : undefined,
        }}
      />
    );
  }
  const subfolderCount = contents.folders.filter((f) => f.kind === 'folder').length;
  const hasSubfolders = subfolderCount > 0;
  const tree = hasSubfolders && includeSubfolders;
  return (
    <ItemListPage
      key={id}
      title={folder.name}
      baseQuery={`${tree ? 'folder-tree' : 'folder'}:${id}`}
      context={{ kind: 'folder', folderId: id, subfolders: tree }}
      subfolders={{ on: includeSubfolders, onChange: setIncludeSubfolders, count: subfolderCount }}
      above={contents.folders.length + contents.boards.length > 0 ? <InFolderSection folderId={id} includeSubfolders={includeSubfolders} /> : undefined}
      countLabel={(total) => folderCountsLabel(total, contents)}
      description={folder.description}
      folder={folder}
      sorts={SORTS}
      ownSort={folder.sort ? `sort:${folder.sort}` : undefined}
    />
  );
}
