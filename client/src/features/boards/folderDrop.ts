import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { qk } from '@/api/queries';
import type { Folder } from '@/api/types';
import { toast } from '@/components/ui/Toast';
import { fileBoards, invalidateBoards } from './api';
import type { BoardSummary } from './types';

/** The drag type of a board card: JSON {@link BoardDrag}. */
export const BOARD_TYPE = 'application/x-pinako-board';

/** A dragged board card: the board, and the folder whose strip it came from (a move). */
export interface BoardDrag {
  id: number;
  from?: number;
}

/** Drag props for a board card; `from` is the folder page it sits on. */
export function boardDragProps(board: Pick<BoardSummary, 'id'>, from?: number) {
  return {
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      const data: BoardDrag = from === undefined ? { id: board.id } : { id: board.id, from };
      e.dataTransfer.setData(BOARD_TYPE, JSON.stringify(data));
      e.dataTransfer.effectAllowed = from === undefined ? 'copy' : 'move';
    },
  };
}

/** What a folder row flashes after a board drop. */
export const boardDropFlash = (added: number, moved: boolean) => (moved ? 'Moved' : added ? '+1 board' : 'Already there');

/**
 * Drop target for board cards on a regular folder (null: none). A card from a
 * folder's strip moves there; one from All boards is added.
 */
export function useBoardDrop(folder: Pick<Folder, 'id'> | null, allowed: boolean) {
  const qc = useQueryClient();
  const [over, setOver] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const on = !!folder && allowed;
  return {
    over: on && over,
    flash,
    props: {
      onDragOver: (e: React.DragEvent) => {
        if (!on || !e.dataTransfer.types.includes(BOARD_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = e.dataTransfer.effectAllowed === 'move' ? 'move' : 'copy';
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: async (e: React.DragEvent) => {
        setOver(false);
        const raw = e.dataTransfer.getData(BOARD_TYPE);
        if (!on || !raw) return;
        e.preventDefault();
        const drag = JSON.parse(raw) as BoardDrag;
        const from = drag.from !== undefined && drag.from !== folder.id ? drag.from : undefined;
        const before = qc.getQueryData<BoardSummary[]>(['boards'])?.find((b) => b.id === drag.id);
        const already = !!before?.folders.some((f) => f.id === folder.id);
        try {
          await fileBoards(folder.id, [drag.id], from);
          setFlash(boardDropFlash(already ? 0 : 1, from !== undefined));
        } catch (err) {
          toast(err instanceof Error ? err.message : String(err), 'error');
          setFlash('failed');
        }
        void invalidateBoards(qc);
        void qc.invalidateQueries({ queryKey: qk.folders });
        setTimeout(() => setFlash(null), 1600);
      },
    },
  };
}
