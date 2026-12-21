import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { openFiles } from '@/api/auth';
import { del, get, put, seg } from '@/api/client';
import { qk, useCan, useInfo, useMe } from '@/api/queries';
import { renameSession, setSession } from '@/api/session';
import type { Paged, User } from '@/api/types';
import { Button, buttonClass, ErrorBox, Spinner, TextField } from '@/components/ui';
import { mediaUrl } from '@/lib/media';
import { Devices } from './Devices';
import { Dialog } from './Dialog';
import { date, RANK_LABEL } from './parts';
import { nameHint } from './accountName';
import s from './SettingsPage.module.css';

export function Account() {
  const me = useMe();
  const can = useCan();
  const info = useInfo().data;
  const qc = useQueryClient();
  const avatarInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [emailPassword, setEmailPassword] = useState('');
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<{ row: string; error: unknown } | null>(null);
  const isAdmin = me.data?.rank === 'administrator';
  // the only administrator can't delete themselves
  const admins = useQuery({
    queryKey: ['users', 'admin-count'],
    queryFn: () => get<Paged<User>>('/users/', { query: { query: 'rank:administrator', limit: 1, fields: 'name' } }).then((r) => r.total),
    enabled: isAdmin && can('users:list'),
  });

  if (me.isPending) return <Spinner />;
  if (me.isError) return <ErrorBox error={me.error} />;
  const u = me.data;
  const run = async (row: string, fn: () => Promise<unknown>, done: string) => {
    setError(null);
    setMsg(null);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: qk.me(u.name) });
      setMsg(done);
      return true;
    } catch (e) {
      setError({ row, error: e });
      return false;
    }
  };
  const update = (body: Record<string, unknown>, files?: Record<string, Blob>) => put<User>(`/user/${seg(u.name)}`, { body: { version: u.version, ...body }, files });
  const rowError = (row: string) => error?.row === row && <ErrorBox error={error.error} />;
  const emailChanged = email !== null && email.trim() !== (u.email || '');
  const onlyAdmin = isAdmin && admins.data === 1;

  const rename = async () => {
    const next = (name ?? '').trim();
    const ok = await run(
      'name',
      async () => {
        const saved = await update({ name: next });
        // the sign-in and the file cookie carry the name
        renameSession(saved.name);
        await openFiles();
        qc.removeQueries({ queryKey: ['user'] });
      },
      'Name changed.',
    );
    if (ok) setName(null);
  };

  return (
    <>
      <div className={s.profile}>
        <span className={s.avatar}>{u.avatarUrl ? <img src={mediaUrl(u.avatarUrl)} alt="" /> : u.name.charAt(0).toUpperCase()}</span>
        <span className={s.rowText}>
          <span className={s.rowTitle}>{u.name}</span>
          <span className={s.hint}>
            {RANK_LABEL[u.rank]} · joined {date(u.creationTime)}
          </span>
        </span>
        {can('users:edit:self:avatar') && (
          <>
            <Button size="sm" onClick={() => avatarInput.current?.click()}>
              Change avatar
            </Button>
            <input
              ref={avatarInput}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void run('avatar', () => update({ avatarStyle: 'manual' }, { avatar: f }), 'Avatar updated.');
              }}
            />
          </>
        )}
      </div>
      {rowError('avatar')}
      {can('users:edit:self:name') && (
        <form
          className={s.formRow}
          onSubmit={(e) => {
            e.preventDefault();
            void rename();
          }}
        >
          <span className={s.row}>
            <span className={s.rowText}>
              <label htmlFor="acct-name" className={s.rowTitle}>
                Name
              </label>
              <span className={s.hint}>{nameHint(info?.config.userNameRegex)}</span>
            </span>
            <span className={s.rowControl}>
              <TextField id="acct-name" label="Name" autoComplete="username" value={name ?? u.name} onChange={(e) => setName(e.target.value)} />
              <Button size="sm" variant={name !== null && name.trim() !== u.name ? 'primary' : 'secondary'} type="submit" disabled={name === null || !name.trim() || name.trim() === u.name}>
                Save
              </Button>
            </span>
          </span>
          {rowError('name')}
        </form>
      )}
      {can('users:edit:self:email') && (
        <form
          className={s.formRow}
          onSubmit={(e) => {
            e.preventDefault();
            void run('email', () => update({ email: (email ?? '').trim() || null, currentPassword: emailPassword }), 'Email saved.').then((ok) => {
              if (!ok) return;
              setEmail(null);
              setEmailPassword('');
            });
          }}
        >
          <span className={s.row}>
            <span className={s.rowText}>
              <label htmlFor="acct-email" className={s.rowTitle}>
                Email
              </label>
              <span className={s.hint}>Used for your Gravatar and password resets.</span>
            </span>
            <span className={s.rowControl}>
              <span className={s.stack}>
                <TextField id="acct-email" label="Email" type="email" value={email ?? (u.email || '')} onChange={(e) => setEmail(e.target.value)} />
                {emailChanged && (
                  <TextField label="Current password" type="password" autoComplete="current-password" placeholder="Current password" value={emailPassword} onChange={(e) => setEmailPassword(e.target.value)} />
                )}
              </span>
              <Button size="sm" type="submit" disabled={!emailChanged || !emailPassword}>
                Save
              </Button>
            </span>
          </span>
          {rowError('email')}
        </form>
      )}
      {can('users:edit:self:pass') && (
        <form
          className={s.formRow}
          onSubmit={(e) => {
            e.preventDefault();
            if (password !== confirm) {
              setError({ row: 'password', error: new Error('The two new passwords are different.') });
              return;
            }
            void run('password', () => update({ password, currentPassword: current }), 'Password changed. Your other devices are signed out.').then((ok) => {
              if (!ok) return;
              setCurrent('');
              setPassword('');
              setConfirm('');
              void qc.invalidateQueries({ queryKey: ['devices'] });
            });
          }}
        >
          <span className={s.row}>
            <span className={s.rowText}>
              <span className={s.rowTitle}>Password</span>
              <span className={s.hint}>Your other devices are signed out when it changes.</span>
            </span>
            <span className={s.stack}>
              <TextField label="Current password" type="password" autoComplete="current-password" placeholder="Current password" value={current} onChange={(e) => setCurrent(e.target.value)} />
              <TextField label="New password" type="password" autoComplete="new-password" placeholder="New password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <TextField label="Repeat new password" type="password" autoComplete="new-password" placeholder="Repeat it" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              <Button size="sm" type="submit" disabled={!current || !password || !confirm}>
                Change password
              </Button>
            </span>
          </span>
          {rowError('password')}
        </form>
      )}
      <Devices user={u.name} />
      {can('items:create') && can('uploads:create:from_url') && (
        <div className={s.row}>
          <span className={s.rowText}>
            <span className={s.rowTitle}>Browser extension</span>
            <span className={s.hint}>
              Save art to Pinako while browsing, from the right-click menu or the toolbar button. Works in Chrome, Edge and Brave. To install, unzip it, open
              the browser's extensions page (chrome://extensions), turn on Developer mode and choose Load unpacked.
            </span>
          </span>
          <a className={buttonClass('secondary', 'sm')} href="/pinako-extension.zip" download>
            Download
          </a>
        </div>
      )}
      {can('users:delete:self') && (
        <div className={s.row}>
          <span className={s.rowText}>
            <span className={s.rowTitle}>Delete account</span>
            <span className={s.hint}>
              {onlyAdmin ? 'You are the only administrator. Make someone else an administrator first.' : 'Removes your account and sign-ins. Items you uploaded stay in the library.'}
            </span>
          </span>
          <Button size="sm" variant="danger" disabled={onlyAdmin} onClick={() => setDeleting(true)}>
            Delete account…
          </Button>
        </div>
      )}
      {msg && <p className={s.ok}>{msg}</p>}
      {deleting && <DeleteAccountDialog user={u} onClose={() => setDeleting(false)} />}
    </>
  );
}

function DeleteAccountDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const uploads = useQuery({
    queryKey: ['user', user.name, 'uploads'],
    queryFn: () => get<User>(`/user/${seg(user.name)}`, { query: { fields: 'uploadedItemCount' } }).then((r) => r.uploadedItemCount),
  });
  const n = uploads.data;
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await del(`/user/${seg(user.name)}`, { body: { version: user.version, password } });
      await del('/file-access', { auth: null }).catch(() => {});
      setSession(null);
      qc.clear();
      navigate('/login', { replace: true, state: { note: 'Your account was deleted.' } });
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };
  return (
    <Dialog
      title="Delete your account?"
      onClose={onClose}
      onSubmit={() => void submit()}
      actions={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="danger" disabled={!password || busy}>
            Delete my account
          </Button>
        </>
      }
    >
      <p>
        This can't be undone. Deleting <strong>{user.name}</strong> also deletes:
      </p>
      <ul>
        <li>your sign-ins on every device</li>
        <li>your drawing practice history and drawings</li>
      </ul>
      <p>
        {n === undefined ? 'The items you uploaded' : `The ${n.toLocaleString()} item${n === 1 ? '' : 's'} you uploaded`}, and all folders and boards, stay in the library. They will show no uploader.
      </p>
      <TextField label="Your password" type="password" autoComplete="current-password" placeholder="Enter your password to confirm" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
      {error != null && <ErrorBox error={error} />}
    </Dialog>
  );
}
