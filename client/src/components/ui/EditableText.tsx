import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cx, MiddleEllipsis } from './index';
import s from './ui.module.css';

export interface EditableTextProps {
  /** What the field is, for screen readers and the empty placeholder. */
  label: string;
  value: string;
  /** Saves the new text; a rejected promise keeps the field open. */
  onSave: (next: string) => Promise<unknown>;
  /** Shown instead of the plain text when not editing (e.g. with links). */
  display?: ReactNode;
  placeholder?: string;
  /** One line (Enter saves) or several (Ctrl+Enter saves). */
  multiline?: boolean;
  disabled?: boolean;
  /** Keep the shown text (or placeholder) on one line, cut in the middle. */
  oneLine?: boolean;
  className?: string;
}

/**
 * Text that turns into a field when clicked. Enter (Ctrl+Enter when
 * multiline) or leaving the field saves, Esc cancels.
 */
export function EditableText({ label, value, onSave, display, placeholder, multiline, disabled, oneLine, className }: EditableTextProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement & HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);
  useEffect(() => {
    const el = field.current;
    if (!editing || !el) return;
    el.focus();
    // Carry on writing where the text ends.
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);

  const cancel = () => {
    setDraft(value);
    setError(null);
    setEditing(false);
  };
  const save = async () => {
    if (saving) return;
    if (draft.trim() === value.trim()) return cancel();
    setSaving(true);
    setError(null);
    try {
      await onSave(draft.trim());
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  if (!editing) {
    const shown = (text: string) => (oneLine ? <MiddleEllipsis text={text} /> : text);
    if (disabled) return value ? <div className={cx(s.editableText, className)}>{display ?? shown(value)}</div> : null;
    return (
      <div
        role="button"
        tabIndex={0}
        aria-label={`${label}: ${value || 'empty'}. Click to edit`}
        className={cx(s.editableText, s.editableIdle, !value && s.editableEmpty, className)}
        onClick={(e) => {
          // Links inside the text still open.
          if ((e.target as HTMLElement).closest('a')) return;
          setEditing(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && e.target === e.currentTarget) {
            e.preventDefault();
            setEditing(true);
          }
        }}
      >
        {value ? (display ?? shown(value)) : shown(placeholder ?? `Add ${label.toLowerCase()}`)}
      </div>
    );
  }

  const common = {
    ref: field,
    'aria-label': label,
    value: draft,
    disabled: saving,
    placeholder,
    className: cx(s.editableField, className),
    onChange: (e: React.ChangeEvent<HTMLTextAreaElement & HTMLInputElement>) => setDraft(e.target.value),
    onBlur: () => void save(),
    onKeyDown: (e: React.KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        cancel();
      } else if (e.key === 'Enter' && (!multiline || e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        void save();
      }
    },
  };
  return (
    <div className={s.editableWrap}>
      {multiline ? <textarea rows={4} {...common} /> : <input {...common} />}
      {error ? (
        <span className={s.editableError} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
