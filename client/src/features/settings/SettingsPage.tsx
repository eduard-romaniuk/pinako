import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { useCan } from '@/api/queries';
import { cx } from '@/components/ui';
import { Page, PageHeader } from '@/components/ui/PageHeader';
import { Account } from './Account';
import { Appearance } from './Appearance';
import { General } from './General';
import { ImportDownloads } from './ImportDownloads';
import { AutotagSettings } from '@/features/autotag/AutotagSettings';
import { BackupsSection } from '@/features/backups/BackupsSection';
import { MaintenanceSection } from '@/features/maintenance/MaintenanceSection';
import { About } from '@/features/updates/About';
import { useUpdateAvailable } from '@/features/updates/api';
import { Library } from './Library';
import { Shortcuts } from './Shortcuts';
import { Users } from './Users';
import s from './SettingsPage.module.css';

type Section = 'look' | 'library' | 'shortcuts' | 'account' | 'about' | 'users' | 'general' | 'import' | 'autotag' | 'backups' | 'maintenance';

/** Sections that hold server settings, with the intro on top. */
const ADMIN_SECTIONS = new Set<Section>(['general', 'import', 'autotag', 'backups']);

interface NavEntry {
  id: Section;
  label: string;
  show: boolean;
  /** A dot after the label: something to look at. */
  mark?: string;
}

export function SettingsPage() {
  const [params, setParams] = useSearchParams();
  const can = useCan();
  const updateAvailable = useUpdateAvailable();
  const admin = can('server_settings:edit');
  // Users is a place to manage accounts, so it sits with the admin sections.
  const manageUsers = admin || can('users:create:any') || can('users:delete:any') || can('users:edit:any:rank');
  const groups: { label: string | null; entries: NavEntry[] }[] = [
    {
      label: null,
      entries: [
        { id: 'look', label: 'Appearance', show: true },
        { id: 'library', label: 'Library', show: true },
        { id: 'shortcuts', label: 'Shortcuts', show: true },
        { id: 'account', label: 'Account', show: true },
        { id: 'about', label: 'About', show: true, mark: updateAvailable ? 'Update available' : undefined },
      ],
    },
    {
      label: 'Server · admins',
      entries: [
        { id: 'users', label: 'Users', show: manageUsers },
        { id: 'general', label: 'General', show: admin },
        { id: 'import', label: 'Import & downloads', show: admin || can('gallery_dl:manage') },
        { id: 'autotag', label: 'Auto-tagging', show: admin },
        { id: 'backups', label: 'Backups', show: admin && can('backups:manage') },
        { id: 'maintenance', label: 'Maintenance', show: can('maintenance:manage') },
      ],
    },
  ];
  const visible = groups.map((g) => ({ ...g, entries: g.entries.filter((x) => x.show) })).filter((g) => g.entries.length);
  const all = visible.flatMap((g) => g.entries);
  const current = (all.find((x) => x.id === params.get('section'))?.id ?? 'look') as Section;

  // On a phone the sections are a row that scrolls: keep the open one in view.
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    nav.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [current]);

  return (
    <Page width="column">
      <PageHeader title="Settings" />
      <div className={s.layout}>
        <nav ref={nav} aria-label="Settings sections" className={s.nav}>
          {visible.map((g) => (
            <div key={g.label ?? 'personal'} className={s.navGroup} role="group" aria-label={g.label ?? 'Personal'}>
              {g.label && <span className={s.navLabel}>{g.label}</span>}
              {g.entries.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  aria-current={current === x.id ? 'page' : undefined}
                  className={cx(s.navItem, current === x.id && s.navOn)}
                  onClick={() => setParams(x.id === 'look' ? {} : { section: x.id }, { replace: true })}
                >
                  {x.label}
                  {x.mark && <span className={s.navMark} role="img" aria-label={x.mark} title={x.mark} />}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className={s.main}>
          {ADMIN_SECTIONS.has(current) && admin && <p className={s.intro}>These settings apply to everyone. A value changed here wins over the server config file. Reset brings back the config file's value.</p>}
          <div className={s.panel}>
            {current === 'look' && <Appearance />}
            {current === 'library' && <Library />}
            {current === 'shortcuts' && <Shortcuts />}
            {current === 'account' && <Account />}
            {current === 'about' && <About />}
            {current === 'users' && <Users />}
            {current === 'general' && <General />}
            {current === 'import' && <ImportDownloads />}
            {current === 'autotag' && <AutotagSettings />}
            {current === 'backups' && <BackupsSection />}
            {current === 'maintenance' && <MaintenanceSection />}
          </div>
        </div>
      </div>
    </Page>
  );
}
