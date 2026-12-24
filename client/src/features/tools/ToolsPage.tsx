import { Navigate, NavLink, Outlet } from 'react-router';
import { cx } from '@/components/ui';
import { NestedPages } from '@/components/ui/PageHeader';
import { PhoneBar } from '@/components/ui/PhoneBar';
import { toolPath } from './tools';
import { useTools } from './useTools';
import s from './ToolsPage.module.css';

/** Auto-tagging, Import folder and Duplicates: a list on the left, the chosen tool on the right. */
export function ToolsPage() {
  const { tools } = useTools();
  return (
    <div className={s.layout}>
      <PhoneBar title="Tools" />
      <nav aria-label="Tools" className={s.nav}>
        <span className={s.navLabel}>Tools</span>
        {tools.map((t) => (
          <NavLink key={t.id} to={toolPath(t.id)} className={({ isActive }) => cx(s.navItem, isActive && s.navOn)}>
            <span className={s.navText}>{t.label}</span>
            {!!t.count && <span className={cx(s.count, t.danger && s.danger)}>{t.count.toLocaleString('en-US')}</span>}
          </NavLink>
        ))}
      </nav>
      <div className={s.main}>
        <NestedPages>
          <Outlet />
        </NestedPages>
      </div>
    </div>
  );
}

/** /tools on its own opens the first tool the user can see. */
export function ToolsIndex() {
  const { tools } = useTools();
  const first = tools[0];
  if (!first) return null;
  return <Navigate to={toolPath(first.id)} replace />;
}

