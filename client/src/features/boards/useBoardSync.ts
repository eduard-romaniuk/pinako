import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/api/client';
import { toast } from '@/components/ui/Toast';
import { invalidateBoards, saveBoard, uploadBoardPreview } from './api';
import { saveOnLeaving } from './leaving';
import { renderPreview } from './preview';
import type { Board, BoardDoc, BoardItem } from './types';

export type SyncStatus = 'saved' | 'dirty' | 'saving' | 'error' | 'readonly';

/** Save a board a moment after the last change. */
const SAVE_DELAY = 1000;
/** Retry after a failed save. */
const RETRY_DELAY = 5000;
/** A fresh card picture at most this often while editing. */
const PREVIEW_EVERY = 30_000;

/**
 * Keeps the server copy of the board up to date: saves the document (and a
 * new name) shortly after changes, one request at a time, and sends a small
 * picture for the board's card now and then and when you leave.
 */
export function useBoardSync({
  board,
  doc,
  items,
  editable,
  onConflict,
}: {
  board: Board;
  doc: BoardDoc;
  items: ReadonlyMap<number, BoardItem>;
  editable: boolean;
  onConflict: () => void;
}) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<SyncStatus>(editable ? 'saved' : 'readonly');
  const [name, setName] = useState(board.name);
  const version = useRef(board.version);
  const savedDoc = useRef(board.doc);
  const latest = useRef({ doc, items, name: board.name });
  latest.current = { doc, items, name: latest.current.name };
  const pendingName = useRef<string | null>(null);
  const busy = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const failed = useRef(false);
  const changedSincePreview = useRef(false);
  const lastPreview = useRef(0);
  const conflict = useRef(onConflict);
  conflict.current = onConflict;

  const sendPreview = useCallback(async () => {
    if (!changedSincePreview.current) return;
    changedSincePreview.current = false;
    lastPreview.current = Date.now();
    try {
      const image = await renderPreview(savedDoc.current, latest.current.items);
      if (image) await uploadBoardPreview(board.id, image);
      invalidateBoards(qc);
    } catch {
      changedSincePreview.current = true;
    }
  }, [board.id, qc]);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (busy.current || !editable) return;
    const sendDoc = latest.current.doc;
    const patch: { name?: string; doc?: BoardDoc } = {};
    if (sendDoc !== savedDoc.current) patch.doc = sendDoc;
    const sendName = pendingName.current;
    if (sendName !== null) patch.name = sendName;
    if (!patch.doc && patch.name === undefined) return;
    busy.current = true;
    setStatus('saving');
    try {
      const res = await saveBoard(board.id, version.current, patch);
      version.current = res.version;
      if (patch.doc) {
        savedDoc.current = sendDoc;
        changedSincePreview.current = true;
      }
      if (patch.name !== undefined && pendingName.current === patch.name) pendingName.current = null;
      failed.current = false;
      busy.current = false;
      const more = latest.current.doc !== savedDoc.current || pendingName.current !== null;
      setStatus(more ? 'dirty' : 'saved');
      if (more) timer.current = window.setTimeout(flush, SAVE_DELAY);
      else if (Date.now() - lastPreview.current > PREVIEW_EVERY) timer.current = window.setTimeout(sendPreview, 2000);
    } catch (e) {
      busy.current = false;
      if (e instanceof ApiError && e.name === 'IntegrityError') {
        toast('Someone else changed this board, so it was reloaded.', 'error');
        savedDoc.current = latest.current.doc;
        pendingName.current = null;
        setStatus('saved');
        conflict.current();
        return;
      }
      setStatus('error');
      if (!failed.current) toast(e instanceof Error ? e.message : 'Could not save the board', 'error');
      failed.current = true;
      timer.current = window.setTimeout(flush, RETRY_DELAY);
    }
  }, [board.id, editable, sendPreview]);

  // A change in the document starts the clock.
  useEffect(() => {
    if (!editable || doc === savedDoc.current) return;
    setStatus((s) => (s === 'saving' ? s : 'dirty'));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, SAVE_DELAY);
  }, [doc, editable, flush]);

  const rename = useCallback(
    (next: string) => {
      latest.current.name = next;
      pendingName.current = next;
      setName(next);
      setStatus('dirty');
      void flush();
    },
    [flush],
  );

  // Leaving: save what is left and refresh the card picture.
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && void flush();
    const onUnload = (e: BeforeUnloadEvent) => {
      if (busy.current || latest.current.doc !== savedDoc.current || pendingName.current !== null) e.preventDefault();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('beforeunload', onUnload);
      window.clearTimeout(timer.current);
      const saved = (async () => {
        await flush();
        // a save already running finishes first
        while (busy.current) await new Promise((r) => setTimeout(r, 100));
        // and what changed while it ran goes after it
        await flush();
        while (busy.current) await new Promise((r) => setTimeout(r, 100));
      })();
      // reopening the board right away waits for this save
      saveOnLeaving(board.id, saved);
      void saved.then(async () => {
        await sendPreview();
        invalidateBoards(qc);
      });
    };
  }, [flush, sendPreview, qc, board.id]);

  return { status, name, rename };
}
