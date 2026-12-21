import { useEffect, useState } from 'react';
import { cx } from '@/components/ui';
import { formatDuration, parseDuration } from './duration';
import s from './Practice.module.css';

/**
 * A small time field: shows "2 min", takes "90s", "1:30", "0.5" (minutes)…
 * The new time counts on Enter or when the field loses focus; text that
 * can't be read puts the old time back.
 */
export function DurationField({ seconds, onChange, label, className, autoFocus }: { seconds: number; onChange: (seconds: number) => void; label: string; className?: string; autoFocus?: boolean }) {
  const [text, setText] = useState(formatDuration(seconds));
  useEffect(() => setText(formatDuration(seconds)), [seconds]);
  const commit = () => {
    const next = parseDuration(text);
    if (next === null) setText(formatDuration(seconds));
    else if (next !== seconds) onChange(next);
    else setText(formatDuration(seconds));
  };
  return (
    <input
      className={cx(s.smallField, s.durationField, className)}
      aria-label={label}
      title="e.g. 45 sec, 2 min, 1:30"
      value={text}
      autoFocus={autoFocus}
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
        } else if (e.key === 'Escape') {
          setText(formatDuration(seconds));
          e.currentTarget.blur();
        }
      }}
      style={{ width: `${Math.max(5, text.length + 2)}ch` }}
    />
  );
}

/** A whole-number field (poses), kept within min..max. */
export function CountField({ value, onChange, label, min = 1, max }: { value: number; onChange: (n: number) => void; label: string; min?: number; max: number }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const n = Math.round(Number(text));
    if (!Number.isFinite(n) || text.trim() === '') return setText(String(value));
    const clamped = Math.max(min, Math.min(max, n));
    setText(String(clamped));
    if (clamped !== value) onChange(clamped);
  };
  return (
    <input
      className={cx(s.smallField, s.countField)}
      aria-label={label}
      inputMode="numeric"
      value={text}
      onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ''))}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
        }
      }}
    />
  );
}
