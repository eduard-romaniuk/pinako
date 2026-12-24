import { useQueryClient } from '@tanstack/react-query';
import { Copy, FolderInput, FolderMinus, FolderPlus, ImageDown, Pencil, SquareArrowOutUpRight, Trash2 } from 'lucide-react';
import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router';
import { qk, useCan, useFolders } from '@/api/queries';
import { Popover } from '@/components/ui/Popover';
import { FolderPicker } from '@/features/folders/FolderPicker';
import { ContextMenu, type MenuItem } from '@/components/ui/ContextMenu';
import { toast } from '@/components/ui/Toast';
import { plural } from '@/lib/format';
import { mediaUrl } from '@/lib/media';
import { ExportBoardDialog } from './ExportDialog';
import { boardKeys, deleteBoard, duplicateBoard, fileBoards, invalidateBoards, renameBoard, unfileBoards } from './api';
import type { BoardSummary } from './types';

/** The top of a board's menu where it is a sheet. */
const boardHeader = (b: BoardSummary) => ({ title: b.name, detail: `Board · ${plural(b.itemCount, 'item')}`, image: b.previewUrl ? mediaUrl(b.previewUrl) : undefined });

const ICON = { size: 15, 'aria-hidden': true } as const;

/** What can be done to a board from its card or its sidebar row. */
export function useBoardActions() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error');
  return {
    open: (b: Pick<BoardSummary, 'id'>) => nav(`/board/${b.id}`),
    rename: async (b: BoardSummary) => {
      const name = window.prompt('Rename board', b.name)?.trim();
      if (!name || name === b.name) return;
      try {
        await renameBoard(b, name);
        qc.removeQueries({ queryKey: boardKeys.one(b.id) });
        invalidateBoards(qc);
      } catch (e) {
        fail(e);
      }
    },
    duplicate: async (b: BoardSummary) => {
      try {
        const copy = await duplicateBoard(b.id);
        invalidateBoards(qc);
        toast(`Made ${copy.name}`);
      } catch (e) {
        fail(e);
      }
    },
    /** File the board into `folderId`; with `from`, it leaves that folder (a move). */
    file: async (b: BoardSummary, folderId: number, folderName: string, from?: number) => {
      try {
        await fileBoards(folderId, [b.id], from);
        toast(from !== undefined ? `Moved ${b.name} to ${folderName}` : b.folders.some((f) => f.id === folderId) ? `Already in ${folderName}` : `Added ${b.name} to ${folderName}`);
      } catch (e) {
        fail(e);
      }
      invalidateBoards(qc);
      void qc.invalidateQueries({ queryKey: qk.folders });
    },
    unfile: async (b: BoardSummary, folderId: number) => {
      try {
        await unfileBoards(folderId, [b.id]);
      } catch (e) {
        fail(e);
      }
      invalidateBoards(qc);
      void qc.invalidateQueries({ queryKey: qk.folders });
    },
    remove: async (b: BoardSummary, onDone?: () => void) => {
      if (!window.confirm(`Delete the board "${b.name}"? The items on it stay in your library.`)) return;
      try {
        await deleteBoard(b);
        qc.removeQueries({ queryKey: boardKeys.one(b.id) });
        invalidateBoards(qc);
        onDone?.();
      } catch (e) {
        fail(e);
      }
    },
  };
}

/**
 * The right-click menu for a board: `menu` opens it, `element` renders it.
 * `folderId` is the folder page the board's card sits on, which adds
 * "Move to folder…" and "Remove from this folder".
 */
export function useBoardMenu(onRemoved?: (b: BoardSummary) => void, folderId?: number) {
  const [target, setTarget] = useState<{ board: BoardSummary; at: { x: number; y: number } } | null>(null);
  const [exporting, setExporting] = useState<number | null>(null);
  const [picking, setPicking] = useState<{ board: BoardSummary; at: { x: number; y: number }; move: boolean } | null>(null);
  const can = useCan();
  const actions = useBoardActions();
  const folderName = useFolders().data?.find((f) => f.id === folderId)?.name ?? 'this folder';

  const items = (b: BoardSummary): MenuItem[] => {
    const list: MenuItem[] = [{ label: 'Open', icon: <SquareArrowOutUpRight {...ICON} />, onSelect: () => actions.open(b) }];
    if (can('boards:edit')) list.push({ label: 'Rename', icon: <Pencil {...ICON} />, onSelect: () => actions.rename(b) });
    list.push({ label: 'Export…', icon: <ImageDown {...ICON} />, disabled: !b.elementCount, onSelect: () => setExporting(b.id) });
    if (can('boards:create')) list.push({ label: 'Duplicate', icon: <Copy {...ICON} />, onSelect: () => actions.duplicate(b) });
    if (can('boards:edit:folders')) {
      const at = target?.at ?? { x: 0, y: 0 };
      list.push({ label: 'Add to folder…', icon: <FolderPlus {...ICON} />, separator: true, onSelect: () => setPicking({ board: b, at, move: false }) });
      if (folderId !== undefined) {
        list.push({ label: 'Move to folder…', icon: <FolderInput {...ICON} />, onSelect: () => setPicking({ board: b, at, move: true }) });
        list.push({ label: `Remove from ${folderName}`, icon: <FolderMinus {...ICON} />, onSelect: () => actions.unfile(b, folderId) });
      }
    }
    if (can('boards:delete')) list.push({ label: 'Delete board', danger: true, icon: <Trash2 {...ICON} />, separator: true, onSelect: () => actions.remove(b, () => onRemoved?.(b)) });
    return list;
  };

  const closeExport = useCallback(() => setExporting(null), []);
  const menu = (e: React.MouseEvent, board: BoardSummary) => {
    e.preventDefault();
    setTarget({ board, at: { x: e.clientX, y: e.clientY } });
  };
  const element = (
    <>
      {target && <ContextMenu label={`Board ${target.board.name}`} header={boardHeader(target.board)} at={target.at} items={items(target.board)} onClose={() => setTarget(null)} />}
      {exporting !== null && <ExportBoardDialog id={exporting} onClose={closeExport} />}
      {picking && (
        // The folder picker opens where the menu was.
        <span style={{ position: 'fixed', left: picking.at.x, top: picking.at.y, width: 0, height: 0 }}>
          <Popover open sheet={{ title: picking.move ? 'Move to folder' : 'Add to folder', detail: picking.board.name }} onOpenChange={(open) => !open && setPicking(null)} trigger={() => null}>
            {(close) => (
              <FolderPicker
                checked={picking.move ? undefined : new Set(picking.board.folders.map((f) => f.id))}
                exclude={picking.move && folderId !== undefined ? new Set([folderId]) : undefined}
                onPick={(f) => {
                  close();
                  setPicking(null);
                  void actions.file(picking.board, f.id, f.name, picking.move ? folderId : undefined);
                }}
              />
            )}
          </Popover>
        </span>
      )}
    </>
  );
  return { menu, element };
}
