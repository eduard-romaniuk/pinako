import { LayoutDashboard, Plus, Search } from 'lucide-react';
import { useState, type ComponentProps } from 'react';
import { Popover } from '@/components/ui/Popover';
import { Highlight, TextField } from '@/components/ui';
import { isTouch } from '@/lib/device';
import { fuzzyFilter } from '@/lib/fuzzy';
import { useAddToBoard, useAddToNewBoard, useBoards } from './api';
import s from './BoardPicker.module.css';
import type { BoardSummary } from './types';

/** Searchable list of boards, with "New board" at the end. */
export function BoardPicker({ onPick, onNew }: { onPick: (board: BoardSummary) => void; onNew: () => void }) {
  const boards = useBoards().data ?? [];
  const [q, setQ] = useState('');
  const needle = q.trim();
  const rows = needle ? fuzzyFilter(boards, needle, (b) => b.name).map(({ item, match }) => ({ board: item, positions: match.positions })) : boards.map((board) => ({ board, positions: undefined }));
  return (
    <div className={s.picker}>
      {/* On touch the keyboard would cover the list, so it waits for a tap. */}
      <TextField label="Find a board" icon={<Search size={14} aria-hidden />} placeholder="Find a board" value={q} onChange={(e) => setQ(e.target.value)} autoFocus={!isTouch()} />
      <div className={s.list}>
        {rows.map(({ board, positions }) => (
          <button key={board.id} type="button" className={s.option} onClick={() => onPick(board)}>
            <LayoutDashboard size={14} aria-hidden color="var(--muted)" />
            <span className={s.label}>
              <Highlight text={board.name} positions={positions} />
            </span>
          </button>
        ))}
        {rows.length === 0 && <span className={s.empty}>{needle ? 'No boards match' : 'No boards yet'}</span>}
        <button type="button" className={s.option} onClick={onNew}>
          <Plus size={14} aria-hidden color="var(--muted)" />
          <span className={s.label}>New board…</span>
        </button>
      </div>
    </div>
  );
}

/** Whatever `trigger` draws opens the list of boards; picking one adds the items to it. */
export function AddToBoard({ ids, ...popover }: { ids: number[] } & Pick<ComponentProps<typeof Popover>, 'trigger' | 'className' | 'sheet'>) {
  const add = useAddToBoard();
  const addNew = useAddToNewBoard();
  return (
    <Popover align="right" {...popover}>
      {(close) => (
        <BoardPicker
          onPick={(b) => {
            close();
            void add(b, ids).catch(() => {});
          }}
          onNew={() => {
            close();
            const name = window.prompt('Name for the new board', 'Untitled board')?.trim();
            if (name) void addNew(ids, name).catch(() => {});
          }}
        />
      )}
    </Popover>
  );
}

/** "Add to board" for the inspector: a button that opens the board list. */
export function AddToBoardButton({ ids, className, label = 'Add to board' }: { ids: number[]; className?: string; label?: string }) {
  return (
    <AddToBoard
      ids={ids}
      trigger={({ toggle, open }) => (
        <button type="button" className={className} onClick={toggle} aria-expanded={open}>
          <Plus size={12} aria-hidden /> {label}
        </button>
      )}
    />
  );
}
