import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, cx, ErrorBox, Select, Spinner, Switch, TextField } from '@/components/ui';
import { toast } from '@/components/ui/Toast';
import { ServerRow } from '@/features/settings/parts';
import { formatBytes } from '@/lib/format';
import m from '@/features/maintenance/Maintenance.module.css';
import {
  backups,
  browserTimeZone,
  folderWarning,
  health,
  invalidateBackups,
  RESTORE_GUIDE,
  runSummary,
  slotsText,
  stepText,
  useBackups,
  whenText,
  WEEKDAYS,
  type BackupStatus,
  type Keep,
  type Schedule,
} from './api';
import s from './Backups.module.css';

const COPIES_SHOWN = 5;

/** Automatic backups for admins: status, settings and the database copies. */
export function BackupsSection() {
  const status = useBackups();
  if (status.isPending) return <Spinner />;
  if (status.isError) return <ErrorBox error={status.error} />;
  const st = status.data;
  return (
    <>
      <Status st={st} />
      <ServerRow<boolean> k="backup.enabled" title="Automatic backups" hint="Export the database and copy new image files to the backup folder on a schedule. Back up now works either way.">
        {({ value, save }) => <Switch aria-label="Automatic backups" checked={!!value} onChange={(v) => void save(v)} />}
      </ServerRow>
      <ServerRow<Schedule> k="backup.schedule" title="When" hint={<ScheduleHint />} format={scheduleText}>
        {({ value, save }) => <ScheduleEditor value={value} onSave={save} />}
      </ServerRow>
      <ServerRow<Keep> k="backup.keep" title="Database copies to keep" hint="The newest copy of each of the last days, weeks and months stays. Older ones are deleted after a successful backup." format={(k) => `${k.daily} daily, ${k.weekly} weekly, ${k.monthly} monthly`}>
        {({ value, save, error }) => <KeepEditor value={value} onSave={save} invalid={!!error} />}
      </ServerRow>
      <ServerRow<boolean> k="backup.copy_files" title="Copy image files" hint="Copy new and changed files from the library. Files deleted from the library stay in the backup until no kept database copy needs them.">
        {({ value, save }) => <Switch aria-label="Copy image files" checked={!!value} onChange={(v) => void save(v)} />}
      </ServerRow>
      <Copies st={st} />
    </>
  );
}

function useAct() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setBusy(false);
      invalidateBackups(qc);
    }
  };
  return { busy, act };
}

function Status({ st }: { st: BackupStatus }) {
  const { busy, act } = useAct();
  const h = health(st);
  const r = st.running;
  const run = st.lastRun;
  const warning = folderWarning(st);
  const f = st.folder;
  const space = [f.used != null && `${formatBytes(f.used)} used`, f.free != null && `${formatBytes(f.free)} free`].filter(Boolean).join(' · ');
  return (
    <section className={m.section}>
      <div className={m.head}>
        <h2 className={m.title}>{r && !r.queued ? 'Backing up' : 'Last backup'}</h2>
        {!r && h !== 'none' && (
          <span className={cx(m.pill, h === 'ok' ? m.pillOk : s.pillWarn)}>
            <span className={m.dot} />
            {h === 'ok' ? 'OK' : 'Failing'}
          </span>
        )}
        <span className={s.grow} />
        {r ? (
          <Button size="sm" disabled={busy || r.cancelling} onClick={() => act(backups.cancel)}>
            Cancel
          </Button>
        ) : (
          <Button size="sm" variant="primary" disabled={busy} onClick={() => act(backups.now)}>
            Back up now
          </Button>
        )}
      </div>

      {r ? (
        <div className={m.progress}>
          <strong>{stepText(r)}</strong>
          {r.step === 'files' && r.total > 0 && (
            <div className={m.progressBar} role="progressbar" aria-valuemin={0} aria-valuemax={r.total} aria-valuenow={r.done}>
              <span style={{ width: `${(r.done / r.total) * 100}%` }} />
            </div>
          )}
          <p className={m.hint}>
            {r.startTime ? `Started ${whenText(r.startTime).replace(/^\w/, (c) => c.toLowerCase())}` : 'Queued'}
            {r.user && ` by ${r.user}`}. Imports and tagging keep running meanwhile; you can leave this page.
          </p>
        </div>
      ) : run ? (
        <p className={s.last}>
          <strong>{whenText(run.start)}</strong>
          <span className={m.hint}>{runSummary(run)}</span>
        </p>
      ) : (
        <p className={m.hint}>No backup yet.</p>
      )}

      {st.failingSince && !r && (
        <p className={m.notice}>
          <span>
            ⚠ {run?.error ?? 'The last backup failed.'} {st.retrying ? 'Trying again every 30 minutes' : 'Failing'} since {whenText(st.failingSince).replace(/^\w/, (c) => c.toLowerCase())}.{' '}
            {st.lastSuccess ? `Last good backup: ${whenText(st.lastSuccess).replace(/^\w/, (c) => c.toLowerCase())}.` : 'No good backup yet.'}
          </span>
        </p>
      )}
      {!st.workerOnline && <p className={m.note}>The worker isn't running, so no backups are made until it runs again.</p>}

      <dl className={s.facts}>
        {!r && (
          <>
            <dt>Next backup</dt>
            <dd>{st.next ? `${whenText(st.next)}${st.retrying ? ' (trying again)' : ''}` : 'Off; Back up now still works'}</dd>
          </>
        )}
        <dt>Folder</dt>
        <dd>
          <code>{f.hostPath}</code>
          {space && ` · ${space}`}
        </dd>
        <dt>Restoring</dt>
        <dd>
          <a href={RESTORE_GUIDE} target="_blank" rel="noreferrer">
            How to restore from a backup ↗
          </a>
        </dd>
      </dl>
      {warning && f.reachable !== false && <p className={m.note}>⚠ {warning}</p>}
    </section>
  );
}

function ScheduleHint() {
  return <>In this browser's time zone ({browserTimeZone()}). A backup that fails is tried again every 30 minutes.</>;
}

const scheduleText = (v: Schedule) => `${v.every === 'week' ? `every ${WEEKDAYS[v.weekday]}` : 'every day'} at ${v.time} (${v.time_zone})`;

function ScheduleEditor({ value, onSave }: { value: Schedule; onSave: (v: Schedule) => Promise<boolean> }) {
  const [time, setTime] = useState<string | null>(null);
  const zone = browserTimeZone();
  // the stored time is in the zone it was saved in; editing saves it in this browser's
  const save = (patch: Partial<Schedule>) => void onSave({ ...value, ...patch, time_zone: zone });
  return (
    <>
      {value.time_zone !== zone && <span className={m.hint}>Saved in {value.time_zone}</span>}
      <Select aria-label="How often" value={value.every} onChange={(e) => save({ every: e.target.value as Schedule['every'] })}>
        <option value="day">Every day</option>
        <option value="week">Every week</option>
      </Select>
      {value.every === 'week' && (
        <Select aria-label="Weekday" value={value.weekday} onChange={(e) => save({ weekday: Number(e.target.value) })}>
          {WEEKDAYS.map((d, i) => (
            <option key={d} value={i}>
              {d}
            </option>
          ))}
        </Select>
      )}
      <span className={m.hint}>at</span>
      <TextField
        label="Time"
        type="time"
        value={time ?? value.time}
        style={{ width: 110 }}
        onChange={(e) => setTime(e.target.value)}
        onBlur={() => {
          if (time && time !== value.time) save({ time });
          setTime(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
      />
    </>
  );
}

function KeepEditor({ value, onSave, invalid }: { value: Keep; onSave: (v: Keep) => Promise<boolean>; invalid: boolean }) {
  const [draft, setDraft] = useState<Keep | null>(null);
  const shown = draft ?? value;
  const commit = async () => {
    if (!draft || JSON.stringify(draft) === JSON.stringify(value)) {
      setDraft(null);
      return;
    }
    if (await onSave(draft)) setDraft(null);
  };
  return (
    <>
      {(['daily', 'weekly', 'monthly'] as const).map((k) => (
        <span key={k} className={s.keep}>
          <TextField
            label={`Keep ${k}`}
            type="number"
            min={k === 'daily' ? 1 : 0}
            value={String(shown[k])}
            aria-invalid={invalid || undefined}
            style={{ width: 64 }}
            onChange={(e) => setDraft({ ...shown, [k]: e.target.value === '' ? 0 : Math.floor(Number(e.target.value)) })}
            onBlur={() => void commit()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void commit();
              if (e.key === 'Escape') setDraft(null);
            }}
          />
          <span className={m.hint}>{k}</span>
        </span>
      ))}
    </>
  );
}

function Copies({ st }: { st: BackupStatus }) {
  const [all, setAll] = useState(false);
  const shown = all ? st.copies : st.copies.slice(0, COPIES_SHOWN);
  return (
    <section className={m.section}>
      <div className={m.head}>
        <h2 className={m.title}>Database copies</h2>
        <span className={m.meta}>{st.copies.length ? `${st.copies.length} kept` : 'None yet'}</span>
      </div>
      {shown.length > 0 && (
        <ul className={s.copies}>
          {shown.map((c) => (
            <li key={c.name}>
              <span title={c.name}>{whenText(c.time)}</span>
              <span className={m.kind}>{slotsText(c.slots)}</span>
              <span className={s.size}>{formatBytes(c.size)}</span>
            </li>
          ))}
        </ul>
      )}
      {!all && st.copies.length > COPIES_SHOWN && (
        <Button variant="ghost" size="sm" className={m.more} onClick={() => setAll(true)}>
          {st.copies.length - COPIES_SHOWN} more
        </Button>
      )}
    </section>
  );
}
