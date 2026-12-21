import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { del, get, post, put } from '@/api/client';
import type { Paged, Unpaged } from '@/api/types';
import { toast } from '@/components/ui/Toast';
import type { Board, BoardDoc, BoardItem, BoardSummary } from './types';
import { BOARD_ITEM_FIELDS } from './types';
import { savedAfterLeaving } from './leaving';

export const boardKeys = {
  all: ['boards'] as const,
  one: (id: number) => ['board', id] as const,
};

/** Every board, most recently edited first, without their contents. */
export function useBoards(enabled = true) {
  return useQuery({
    queryKey: boardKeys.all,
    enabled,
    queryFn: () => get<Unpaged<BoardSummary>>('/boards').then((r) => r.results),
  });
}

/** One board with its document. Kept fresh by the editor itself, not by refetching. */
export function useBoard(id: number) {
  return useQuery({
    queryKey: boardKeys.one(id),
    // a save from the last time the board was open lands first
    queryFn: () => savedAfterLeaving(id).then(() => get<Board>(`/board/${id}`)),
    enabled: id > 0,
    staleTime: Infinity,
    gcTime: 0,
  });
}

/** Refreshes the board lists, and the items, which list the boards they are on. */
export const invalidateBoards = (qc: QueryClient) => {
  void qc.invalidateQueries({ queryKey: ['item'] });
  return qc.invalidateQueries({ queryKey: boardKeys.all });
};

/** Files boards into a folder; with `from`, they leave that folder (a move). */
export const fileBoards = (folderId: number, boards: number[], from?: number) =>
  post(`/folder/${folderId}/boards`, { body: from === undefined ? { boards } : { boards, from } });
export const unfileBoards = (folderId: number, boards: number[]) => del(`/folder/${folderId}/boards`, { body: { boards } });

export const createBoard = (name?: string) => post<Board>('/boards', { body: name ? { name } : {} });
export const renameBoard = (b: Pick<BoardSummary, 'id' | 'version'>, name: string) => put<Board>(`/board/${b.id}`, { body: { version: b.version, name } });
export const saveBoard = (id: number, version: number, patch: { name?: string; doc?: BoardDoc }) => put<Board>(`/board/${id}`, { body: { version, ...patch } });
export const deleteBoard = (b: Pick<BoardSummary, 'id' | 'version'>) => del(`/board/${b.id}`, { body: { version: b.version } });
export const duplicateBoard = (id: number) => post<Board>(`/board/${id}/duplicate`);
export const addItemsToBoard = (id: number, items: number[]) => post<BoardSummary & { added: number }>(`/board/${id}/items`, { body: { items } });
export const uploadBoardPreview = (id: number, image: Blob) => post<BoardSummary>(`/board/${id}/preview`, { files: { preview: image } });

/** The items with these ids, as a board draws them. */
export async function fetchBoardItems(ids: number[]): Promise<BoardItem[]> {
  const out: BoardItem[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const page = await get<Paged<BoardItem>>('/items/', { query: { query: `id:${chunk.join(',')}`, limit: 100, fields: BOARD_ITEM_FIELDS } });
    out.push(...page.results);
  }
  return out;
}

const plural = (n: number) => (n === 1 ? '1 item' : `${n} items`);

/** Add items to a board from a list (no board open), with a toast. */
export function useAddToBoard() {
  const qc = useQueryClient();
  return async (board: Pick<BoardSummary, 'id' | 'name'>, ids: number[]) => {
    try {
      const r = await addItemsToBoard(board.id, ids);
      invalidateBoards(qc);
      qc.removeQueries({ queryKey: boardKeys.one(board.id) });
      toast(r.added ? `Added ${plural(r.added)} to ${board.name}` : `Already on ${board.name}`);
      return r.added;
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not add to the board', 'error');
      throw e;
    }
  };
}

/** Make a board named `name` and put the items on it. */
export function useAddToNewBoard() {
  const qc = useQueryClient();
  const add = useAddToBoard();
  return async (ids: number[], name = 'Untitled board') => {
    const board = await createBoard(name);
    invalidateBoards(qc);
    await add(board, ids);
    return board;
  };
}
