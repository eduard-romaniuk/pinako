import { NavLink } from 'react-router';
import { cx } from '@/components/ui';
import s from './Practice.module.css';

/** Start and History, in the header of the Practice pages. */
export function PracticeTabs() {
  const tab = ({ isActive }: { isActive: boolean }) => cx(s.tab, isActive && s.tabOn);
  return (
    <nav className={s.tabs} aria-label="Practice">
      <NavLink to="/practice" end className={tab}>
        Start
      </NavLink>
      <NavLink to="/practice/history" className={tab}>
        History
      </NavLink>
    </nav>
  );
}
