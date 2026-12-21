import { useEffect } from 'react';
import { Button } from '@/components/ui';
import s from './ExportDialog.module.css';

/** Asked when frames that have things inside are deleted: keep the things on the board, or delete them too. */
export function DeleteFrameDialog({ frames, onChoose, onCancel }: { frames: number; onChoose: (withContents: boolean) => void; onCancel: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);
  return (
    <div className={s.backdrop} onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div role="dialog" aria-modal="true" aria-labelledby="delete-frame-title" className={s.dialog}>
        <h2 id="delete-frame-title" className={s.title}>
          {frames === 1 ? 'Delete this frame?' : `Delete these ${frames} frames?`}
        </h2>
        <p className={s.note}>{frames === 1 ? 'There are things inside it.' : 'There are things inside them.'} Keep them on the board, or delete them too?</p>
        <div className={s.actions}>
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant="danger" onClick={() => onChoose(true)}>
            Delete the contents too
          </Button>
          <Button variant="primary" autoFocus onClick={() => onChoose(false)}>
            Keep the contents
          </Button>
        </div>
      </div>
    </div>
  );
}
