import { useEffect, type FormEvent, type ReactNode } from 'react';
import { useBackCloses } from '@/lib/backCloses';
import { useIsPhone } from '@/lib/device';
import s from './Modal.module.css';

/**
 * The frame of a modal dialog: the dimmed backdrop and the box. Escape or a
 * click outside closes it, unless it is `locked` (e.g. while saving). With
 * `onSubmit` the box is a form.
 */
export function Modal({
  labelledBy,
  width,
  compact,
  locked,
  onClose,
  onSubmit,
  children,
}: {
  /** The id of the dialog's title, a `ModalTitle`. */
  labelledBy: string;
  /** The box's width in px. */
  width: number;
  /** Less room between the parts. */
  compact?: boolean;
  locked?: boolean;
  onClose: () => void;
  onSubmit?: () => void;
  children: ReactNode;
}) {
  useBackCloses(useIsPhone() && !locked, onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || locked) return;
      e.stopPropagation();
      onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, locked]);
  const box = { role: 'dialog', 'aria-modal': true, 'aria-labelledby': labelledBy, className: compact ? `${s.dialog} ${s.compact}` : s.dialog, style: { width: `min(${width}px, 100%)` } } as const;
  return (
    <div className={s.backdrop} onMouseDown={(e) => e.target === e.currentTarget && !locked && onClose()}>
      {onSubmit ? (
        <form
          {...box}
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          {children}
        </form>
      ) : (
        <div {...box}>{children}</div>
      )}
    </div>
  );
}

export function ModalTitle({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className={s.title}>
      {children}
    </h2>
  );
}
