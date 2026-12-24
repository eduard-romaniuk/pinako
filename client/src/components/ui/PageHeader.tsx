import { createContext, useContext, type CSSProperties, type ReactNode } from 'react';
import { useIsPhone } from '@/lib/device';
import { Button, cx } from './index';
import { BarButton, PhoneBar } from './PhoneBar';
import s from './PageHeader.module.css';

export interface PageHeaderProps {
  title: ReactNode;
  /** Inline style for the title, e.g. an artist's tag colour. */
  titleStyle?: CSSProperties;
  /** Right after the title: a count, a status pill. */
  meta?: ReactNode;
  /** Switches between the page's views, after the title. */
  tabs?: ReactNode;
  /** The page's actions, at the right edge. */
  actions?: ReactNode;
  /** The page's one main action, after the others; an icon in the phone's top bar. */
  main?: { label: string; icon: ReactNode; onClick: () => void } | false;
  /** A small line above the title, e.g. a link back. */
  above?: ReactNode;
  className?: string;
}

const Nested = createContext(false);

/** Around pages shown inside another one that has the phone's top bar: their headers stay in the page. */
export function NestedPages({ children }: { children: ReactNode }) {
  return <Nested.Provider value>{children}</Nested.Provider>;
}

/**
 * The header every page shares: one title size, its meta right after it,
 * and one slot for actions on the right. Spacing around it comes from the
 * page (see `Page`). On the phone layout it is the top bar, with the tabs
 * and other actions in a row under it.
 */
export function PageHeader({ title, titleStyle, meta, tabs, actions, main, above, className }: PageHeaderProps) {
  const nested = useContext(Nested);
  const phone = useIsPhone();
  if (phone && !nested) {
    return (
      <>
        <PhoneBar title={title} titleStyle={titleStyle} meta={meta} className={s.pageBar}>
          {main && (
            <BarButton label={main.label} onClick={main.onClick}>
              {main.icon}
            </BarButton>
          )}
        </PhoneBar>
        {(above || tabs || actions) && (
          <div className={s.under}>
            {above}
            {tabs}
            {actions}
          </div>
        )}
      </>
    );
  }
  return (
    <header className={cx(s.header, className)}>
      {above && <div className={s.above}>{above}</div>}
      <div className={s.row}>
        <div className={s.titleGroup}>
          <h1 className={s.title} style={titleStyle}>
            {title}
          </h1>
          {tabs}
          {meta}
        </div>
        {(actions || main) && (
          <div className={s.actions}>
            {actions}
            {main && (
              <Button variant="primary" icon={main.icon} onClick={main.onClick}>
                {main.label}
              </Button>
            )}
          </div>
        )}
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
