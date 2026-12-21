import type { ReactNode } from 'react';
import { cx } from '@/components/ui';
import s from './AutotagPage.module.css';

/** The tabs over a list of worker jobs, with room on the right for an action. */
export function JobTabs<T extends string>({ label, tabs, tab, onTab, children }: { label: string; tabs: { id: T; label: string }[]; tab: T; onTab: (tab: T) => void; children?: ReactNode }) {
  return (
    <div className={s.tabs} role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={cx(s.tab, tab === t.id && s.tabOn)} onClick={() => onTab(t.id)}>
          {t.label}
        </button>
      ))}
      <span className={s.right} />
      {children}
    </div>
  );
}
