import { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { cx } from './index';
import s from './ui.module.css';

export type ToastKind = 'info' | 'ok' | 'error';
/** A button in the toast, such as Undo. */
export interface ToastAction {
  label: string;
  run: () => void;
}
interface ToastState {
  text: string;
  kind: ToastKind;
  action?: ToastAction;
}

/** How long (ms) a finished toast stays up. */
const SHOW_MS = 2500;
/** Longer with a button, to leave time to press it. */
const SHOW_ACTION_MS = 7000;

let current: ToastState | null = null;
let timer: number | undefined;
const listeners = new Set<() => void>();

/**
 * Show a short message at the bottom of the window. A new toast replaces the
 * one on screen; an "info" toast (work in progress) stays until replaced.
 */
export function toast(text: string, kind: ToastKind = 'ok', action?: ToastAction) {
  current = { text, kind, action };
  window.clearTimeout(timer);
  if (kind !== 'info') timer = window.setTimeout(() => setToast(null), action ? SHOW_ACTION_MS : kind === 'error' ? SHOW_MS * 2 : SHOW_MS);
  listeners.forEach((l) => l());
}

function setToast(next: ToastState | null) {
  current = next;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Mounted once in the app shell. */
export function Toaster() {
  const t = useSyncExternalStore(subscribe, () => current);
  if (!t) return null;
  return createPortal(
    <div className={cx(s.toast, t.kind === 'error' && s.toastError)} role={t.kind === 'error' ? 'alert' : 'status'}>
      {t.text}
      {t.action && (
        <button
          type="button"
          className={s.toastAction}
          onClick={() => {
            setToast(null);
            t.action!.run();
          }}
        >
          {t.action.label}
        </button>
      )}
    </div>,
    document.body,
  );
}
