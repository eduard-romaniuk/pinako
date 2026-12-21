import { ChevronDown } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { cx } from '@/components/ui';
import { useDevicePref } from '@/lib/devicePref';
import s from './Tools.module.css';

/**
 * A section of the session's rail that folds away under its title. Whether
 * it is folded is remembered per browser under `practice.rail.<name>`.
 */
export function RailSection({ name, title, actions, children }: { name: string; title: string; actions?: ReactNode; children?: ReactNode }) {
  const [open, setOpen] = useDevicePref<boolean>(`practice.rail.${name}`, true);
  const id = useId();
  return (
    <section className={s.section} aria-label={title}>
      <div className={s.sectionHead}>
        <button type="button" className={s.fold} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          <ChevronDown size={14} className={cx(s.chevron, !open && s.chevronShut)} aria-hidden />
          <span className={s.sectionLabel}>{title}</span>
        </button>
        {actions && <div className={s.sectionActions}>{actions}</div>}
      </div>
      {open && children && (
        <div id={id} className={s.sectionBody}>
          {children}
        </div>
      )}
    </section>
  );
}
