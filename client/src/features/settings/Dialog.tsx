import { useId, type ReactNode } from 'react';
import { Modal, ModalTitle } from '@/components/ui/Modal';
import s from './Dialog.module.css';

/** A small modal form for Settings (delete account, reset a password, ...). Escape or Cancel closes it. */
export function Dialog({ title, children, actions, onClose, onSubmit }: { title: string; children: ReactNode; actions: ReactNode; onClose: () => void; onSubmit: () => void }) {
  const id = useId();
  return (
    <Modal labelledBy={id} width={480} compact onClose={onClose} onSubmit={onSubmit}>
      <ModalTitle id={id}>{title}</ModalTitle>
      <div className={s.body}>{children}</div>
      <div className={s.actions}>{actions}</div>
    </Modal>
  );
}
