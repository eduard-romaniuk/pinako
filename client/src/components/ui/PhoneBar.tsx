import { Menu } from 'lucide-react';
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';
import { setDrawerOpen, useDrawerOpen } from '@/lib/drawer';
import { useIsPhone } from '@/lib/device';
import { cx } from './index';
import s from './PhoneBar.module.css';

/** An icon button in the phone's top bar. */
export function BarButton({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} className={cx(s.button, className)} {...rest}>
      {children}
    </button>
  );
}

/** Opens the menu (the sidebar) on the phone layout; nothing elsewhere. */
export function MenuButton() {
  const phone = useIsPhone();
  const open = useDrawerOpen();
  if (!phone) return null;
  return (
    <BarButton label="Menu" aria-haspopup="dialog" aria-expanded={open} data-menu-button onClick={() => setDrawerOpen(true)}>
      <Menu size={22} strokeWidth={1.8} aria-hidden />
    </BarButton>
  );
}

/**
 * The phone layout's top bar: the menu button, the page's title and its main
 * actions as icon buttons. Pages with a `PageHeader` get it from there; a
 * page with a header of its own puts this on top. Nothing outside the phone
 * layout.
 */
export function PhoneBar({ title, titleStyle, meta, start, className, children }: { title: ReactNode; titleStyle?: CSSProperties; meta?: ReactNode; /** In place of the menu button, e.g. Cancel. */ start?: ReactNode; className?: string; children?: ReactNode }) {
  if (!useIsPhone()) return null;
  return (
    <header className={cx(s.bar, className)}>
      {start ?? <MenuButton />}
      <div className={s.heading}>
        <h1 className={s.title} style={titleStyle}>
          {title}
        </h1>
        {meta}
      </div>
      {children}
    </header>
  );
}

/** The bar's frame with other contents, e.g. an open search field. */
export function PhoneBarFrame({ children }: { children: ReactNode }) {
  return <header className={s.bar}>{children}</header>;
}
