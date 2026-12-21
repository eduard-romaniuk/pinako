import type { CSSProperties, ReactNode } from 'react';
import { cx } from './index';
import s from './PageHeader.module.css';

export interface PageHeaderProps {
  title: ReactNode;
  /** Inline style for the title, e.g. an artist's tag colour. */
  titleStyle?: CSSProperties;
  /** Right after the title: a count, a status pill, tabs. */
  meta?: ReactNode;
  /** The page's actions, at the right edge. */
  actions?: ReactNode;
  /** A small line above the title, e.g. a link back. */
  above?: ReactNode;
  className?: string;
}

/**
 * The header every page shares: one title size, its meta right after it,
 * and one slot for actions on the right. Spacing around it comes from the
 * page (see `Page`).
 */
export function PageHeader({ title, titleStyle, meta, actions, above, className }: PageHeaderProps) {
  return (
    <header className={cx(s.header, className)}>
      {above && <div className={s.above}>{above}</div>}
      <div className={s.row}>
        <div className={s.titleGroup}>
          <h1 className={s.title} style={titleStyle}>
            {title}
          </h1>
          {meta}
        </div>
        {actions && <div className={s.actions}>{actions}</div>}
      </div>
    </header>
  );
}

/** Muted text for a header's meta slot, e.g. "4 boards". */
export function PageMeta({ children }: { children: ReactNode }) {
  return <span className={s.meta}>{children}</span>;
}

/**
 * A page's frame. `full` pages (lists, Tags, Artists, Boards) use the whole
 * width; `column` pages (forms and status pages) sit in a centred column so
 * a wide window doesn't leave them stuck to the left.
 */
export function Page({ width = 'full', className, children, as: Tag = 'main' }: { width?: 'full' | 'column'; className?: string; children: ReactNode; as?: 'main' | 'div' }) {
  return <Tag className={cx(s.page, width === 'column' && s.column, className)}>{children}</Tag>;
}
