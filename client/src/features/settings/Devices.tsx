import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Monitor, Puzzle, Smartphone, SquareTerminal } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { signOut } from '@/api/auth';
import { del, get, seg } from '@/api/client';
import type { UserToken } from '@/api/types';
import { Button, ErrorBox, Spinner } from '@/components/ui';
import { formatAgo, formatDate } from '@/lib/format';
import { describeToken, isActiveNow, orderDevices } from './deviceInfo';
import s from './SettingsPage.module.css';

const ICONS = { desktop: Monitor, phone: Smartphone, script: SquareTerminal, extension: Puzzle };

/** Where you are signed in, with Sign out per device and for all others. */
export function Devices({ user }: { user: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const key = ['devices', user];
  // refreshed each time the Account section opens
  const tokens = useQuery({ queryKey: key, queryFn: () => get<{ results: UserToken[] }>(`/user-tokens/${seg(user)}`).then((r) => orderDevices(r.results)), staleTime: 0 });
  const [error, setError] = useState<unknown>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e);
    }
    await qc.invalidateQueries({ queryKey: key });
  };
  const others = tokens.data?.filter((t) => !t.current) ?? [];
  return (
    <div className={s.devices}>
      <span className={s.rowText}>
        <span className={s.rowTitle}>Signed-in devices</span>
      </span>
      {tokens.isPending ? (
        <Spinner />
      ) : tokens.isError ? (
        <ErrorBox error={tokens.error} />
      ) : (
        <ul className={s.deviceList}>
          {tokens.data.map((t) => {
            const { label, kind } = describeToken(t);
            const Icon = ICONS[kind];
            const active = isActiveNow(t.lastUsageTime);
            const script = kind === 'script';
            return (
              <li key={t.token} className={s.device}>
                <span className={s.deviceIcon}>
                  <Icon size={16} aria-hidden />
                </span>
                <span className={s.rowText}>
                  <span className={s.rowHead}>
                    <span className={s.rowTitle}>{label}</span>
                    {t.current && <span className={s.badge}>This device</span>}
                  </span>
                  <span className={s.hint}>
                    {active ? <span className={s.active}>Active now</span> : t.lastUsageTime ? `Last used ${formatAgo(t.lastUsageTime)}` : 'Never used'}
                    {t.lastIp && ` · ${t.lastIp}`}
                    {` · ${script ? 'created' : 'signed in'} ${formatDate(t.creationTime)}`}
                    {script && t.note && ` · "${t.note}"`}
                  </span>
                </span>
                <Button
                  size="sm"
                  onClick={() =>
                    t.current
                      ? void signOut().then(() => {
                          qc.clear();
                          navigate('/login');
                        })
                      : void run(() => del(`/user-token/${seg(user)}/${seg(t.token)}`, { body: { version: t.version } }))
                  }
                >
                  Sign out
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {others.length > 0 && (
        <span className={s.devicesFoot}>
          <Button
            size="sm"
            onClick={() => {
              if (window.confirm(`Sign out ${others.length} other device${others.length === 1 ? '' : 's'}?`)) void run(() => del(`/user-tokens/${seg(user)}`, { query: { 'except-current': 'true' } }));
            }}
          >
            Sign out all other devices
          </Button>
        </span>
      )}
      {error != null && <ErrorBox error={error} />}
    </div>
  );
}
