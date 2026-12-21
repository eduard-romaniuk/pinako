import { ChevronDown, ChevronRight, X } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { cx } from '@/components/ui';
import s from './FiltersPanel.module.css';

/**
 * A non-tag filter in the Filters panel, folded to one line: its name, what
 * it is set to and a clear button. A click on the line opens its controls
 * under it. `summary` is empty while the filter isn't in use.
 */
export function FoldSection({
  title,
  summary,
  open,
  onToggle,
  onClear,
  children,
}: {
  title: string;
  summary: string;
  open: boolean;
  onToggle: () => void;
  onClear: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div className={s.fold}>
      <div className={cx(s.foldLine, open && s.foldOpen)}>
        <button type="button" className={s.foldToggle} aria-expanded={open} aria-controls={id} onClick={onToggle}>
          <Chevron size={14} className={s.foldChevron} aria-hidden />
          <span className={s.foldName}>{title}</span>
          {summary && (
            <span className={s.foldSummary} title={summary}>
              {summary}
            </span>
          )}
          {summary && <span className={s.foldDot} aria-hidden />}
        </button>
        {summary && (
          <button type="button" className={s.foldClear} onClick={onClear} aria-label={`Clear ${title}`} title={`Clear ${title}`}>
            <X size={14} aria-hidden />
          </button>
        )}
      </div>
      {open && (
        <div id={id} className={s.foldBody}>
          {children}
        </div>
      )}
    </div>
  );
}

/** What each section gets from the panel: the tokens, and whether it is the open one. */
export interface FoldProps {
  tokens: string[];
  onChange: (tokens: string[]) => void;
  open: boolean;
  onToggle: () => void;
}
