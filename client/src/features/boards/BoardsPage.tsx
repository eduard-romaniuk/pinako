import { useQueryClient } from '@tanstack/react-query';
import { LayoutDashboard, MoreHorizontal, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useCan } from '@/api/queries';
import { Button, EmptyState, ErrorBox, Select, Spinner } from '@/components/ui';
import { Page, PageHeader, PageMeta } from '@/components/ui/PageHeader';
import { toast } from '@/components/ui/Toast';
import { mediaUrl } from '@/lib/media';
import { formatAgo } from '@/lib/format';
import { createBoard, invalidateBoards, useBoards } from './api';
import s from './BoardsPage.module.css';
import type { BoardSummary } from './types';
import { useBoardMenu } from './useBoardMenu';
import { boardDragProps } from './folderDrop';

type Sort = 'edited' | 'name';

const itemsText = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'item' : 'items'}`;

function Card({ board, onMenu, draggable }: { board: BoardSummary; onMenu: (e: React.MouseEvent) => void; draggable: boolean }) {
  return (
    <Link to={`/board/${board.id}`} className={s.card} onContextMenu={onMenu} {...(draggable ? boardDragProps(board) : { draggable: false })}>
      <div className={s.preview}>
        {board.previewUrl ? <img src={mediaUrl(board.previewUrl)} alt="" loading="lazy" /> : <span className={s.emptyPreview}>{board.elementCount ? 'Open to draw the preview' : 'Empty board'}</span>}
      </div>
      <div className={s.cardBody}>
        <div className={s.cardName}>{board.name}</div>
        <div className={s.cardMeta}>
          {itemsText(board.itemCount)} · edited {formatAgo(board.lastEditTime)}
        </div>
        {board.folders.length > 0 && (
          <div className={s.cardFolders} title={board.folders.map((f) => f.name).join(', ')}>
            in {board.folders.map((f) => f.name).join(', ')}
          </div>
        )}
      </div>
      <button
        type="button"
        className={s.more}
        aria-label={`${board.name} actions`}
        aria-haspopup="menu"
        onClick={(e) => {
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          onMenu({ preventDefault: () => {}, clientX: r.right, clientY: r.bottom } as React.MouseEvent);
        }}
      >
        <MoreHorizontal size={16} aria-hidden />
      </button>
    </Link>
  );
}

/** All boards as cards, filed in folders or not. */
export function BoardsPage() {
  const boards = useBoards();
  const can = useCan();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [sort, setSort] = useState<Sort>('edited');
  const { menu, element } = useBoardMenu();

  const list = useMemo(() => {
    const all = boards.data ?? [];
    return sort === 'name' ? [...all].sort((a, b) => a.name.localeCompare(b.name)) : all;
  }, [boards.data, sort]);

  const create = async () => {
    try {
      const board = await createBoard();
      invalidateBoards(qc);
      nav(`/board/${board.id}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  return (
    <Page>
      <PageHeader
        title="All boards"
        meta={boards.data && <PageMeta>{boards.data.length === 1 ? '1 board' : `${boards.data.length} boards`}</PageMeta>}
        actions={
          <>
            <Select aria-label="Sort boards" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="edited">Sort: Last edited</option>
              <option value="name">Sort: Name</option>
            </Select>
            {can('boards:create') && (
              <Button variant="primary" icon={<Plus size={15} aria-hidden />} onClick={create}>
                New board
              </Button>
            )}
          </>
        }
      />
      {boards.isPending && <Spinner />}
      {boards.isError && <ErrorBox error={boards.error} />}
      {boards.data && list.length === 0 && (
        <EmptyState title="No boards yet">
          <LayoutDashboard size={20} aria-hidden />
        </EmptyState>
      )}
      <div className={s.grid}>
        {list.map((b) => (
          <Card key={b.id} board={b} onMenu={(e) => menu(e, b)} draggable={can('boards:edit:folders')} />
        ))}
      </div>
      {element}
    </Page>
  );
}
