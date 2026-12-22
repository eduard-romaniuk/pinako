import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useCan, useInfo } from '@/api/queries';
import { Button, cx, ErrorBox, Spinner, Switch } from '@/components/ui';
import { toast } from '@/components/ui/Toast';
import { whenText } from '@/features/backups/api';
import { ServerRow } from '@/features/settings/parts';
import { formatDate } from '@/lib/format';
import { badge, checkForUpdates, RELEASES_PAGE, UPDATE_COMMANDS, UPDATE_GUIDE, updatesKey, useUpdates, versionTitle, type Release, type UpdateStatus } from './api';
import m from '@/features/maintenance/Maintenance.module.css';
import s from './About.module.css';

/** This version; for admins also the newer ones, how to update and the switch for looking. */
export function About() {
  const can = useCan();
  const info = useInfo();
  const updates = useUpdates();
  if (!can('updates:view')) {
    if (info.isPending) return <Spinner />;
    return (
      <section className={m.section}>
        <h2 className={s.version}>{versionTitle(info.data?.version)}</h2>
        <p className={m.hint}>
          <AllReleases />
        </p>
      </section>
    );
  }
  if (updates.isPending) return <Spinner />;
  if (updates.isError) return <ErrorBox error={updates.error} />;
  const st = updates.data;
  return (
    <>
      <Version st={st} />
      {st.missing.length > 0 && (
        <>
          <WhatsNew version={st.version} releases={st.missing} />
          <HowToUpdate />
        </>
      )}
      {can('server_settings:edit') && (
        <ServerRow<boolean> k="updates.check" title="Check for updates" hint="Once a day the server asks GitHub for the list of Pinako releases. Nothing about your library is sent.">
          {({ value, save }) => <Switch aria-label="Check for updates" checked={!!value} onChange={(v) => void save(v)} />}
        </ServerRow>
      )}
    </>
  );
}

const AllReleases = () => (
  <a href={RELEASES_PAGE} target="_blank" rel="noreferrer">
    All releases
  </a>
);

const lowerFirst = (text: string) => text.replace(/^\w/, (c) => c.toLowerCase());

function Version({ st }: { st: UpdateStatus }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const pill = badge(st);
  const check = async () => {
    setBusy(true);
    try {
      qc.setQueryData(updatesKey, await checkForUpdates());
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const facts = [
    st.releaseTime && `Released ${formatDate(st.releaseTime)}`,
    !st.version && st.latest && `Newest release: ${st.latest}`,
    !st.enabled && 'Not checking for updates',
    st.enabled && !st.error && (st.checkedAt ? `Last checked ${lowerFirst(whenText(st.checkedAt))}` : 'Not checked yet'),
  ].filter(Boolean);
  return (
    <section className={m.section}>
      <div className={m.head}>
        <h2 className={s.version}>{versionTitle(st.version)}</h2>
        {pill && (
          <span className={cx(m.pill, pill.kind === 'ok' ? m.pillOk : s.pillUpdate)}>
            <span className={m.dot} />
            {pill.text}
          </span>
        )}
        {st.enabled && (
          <Button size="sm" className={s.check} disabled={busy} onClick={() => void check()}>
            {busy ? 'Checking…' : 'Check now'}
          </Button>
        )}
      </div>
      <p className={m.hint}>
        {facts.map((f) => `${f} · `)}
        <AllReleases />
      </p>
      {st.enabled && st.error && st.triedAt && (
        <p className={m.note} title={st.error}>
          Couldn't get the releases from GitHub {lowerFirst(whenText(st.triedAt))}. The server tries again once a day.
          {st.checkedAt && ` Last answer: ${lowerFirst(whenText(st.checkedAt))}.`}
        </p>
      )}
    </section>
  );
}

function WhatsNew({ version, releases }: { version: string | null; releases: Release[] }) {
  return (
    <section className={m.section}>
      <h2 className={m.title}>What's new since {version}</h2>
      {releases.flatMap((r) =>
        r.upgradeNotes.map((note) => (
          <p key={r.version + note} className={m.note}>
            Before you update to {r.version}: {note}
          </p>
        )),
      )}
      {releases.map((r) => (
        <div key={r.version} className={s.release}>
          <h3 className={s.releaseHead}>
            {r.version}
            <span className={s.date}>{formatDate(r.time)}</span>
          </h3>
          <ul className={s.changes}>
            {r.changes.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function HowToUpdate() {
  return (
    <section className={m.section}>
      <h2 className={m.title}>How to update</h2>
      <p className={m.hint}>
        Make a backup, then run this in Pinako's folder on the server.{' '}
        <a href={UPDATE_GUIDE} target="_blank" rel="noreferrer">
          Update guide
        </a>
      </p>
      <pre className={s.commands}>{UPDATE_COMMANDS.join('\n')}</pre>
    </section>
  );
}
