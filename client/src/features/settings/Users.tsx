import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { del, get, post, put, seg } from '@/api/client';
import { useCan, useMe } from '@/api/queries';
import type { Paged, Rank, User } from '@/api/types';
import { Button, ErrorBox, IconButton, Menu, MenuItem, Select, Spinner, Switch, TextField } from '@/components/ui';
import { Popover } from '@/components/ui/Popover';
import { Dialog } from './Dialog';
import { date, RANK_LABEL, RANKS, ServerRow } from './parts';
import { useServerSettings } from './serverSettings';
import { canManage, deleteConfirmed, generatePassword, REGISTRATION_RANKS } from './manageUsers';
import s from './SettingsPage.module.css';

export function Users() {
  const can = useCan();
  const qc = useQueryClient();
  const me = useMe().data;
  const users = useQuery({
    queryKey: ['users'],
    queryFn: () =>
      get<Paged<User>>('/users/', { query: { query: 'sort:name', limit: 100, fields: 'name,rank,version,creationTime,lastLoginTime,avatarUrl,uploadedItemCount' } }).then((r) => r.results),
  });
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [rank, setRank] = useState<Rank>('regular');
  const [error, setError] = useState<unknown>(null);
  const [dialog, setDialog] = useState<{ kind: 'reset' | 'delete'; user: User } | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: ['users'] });
      return true;
    } catch (e) {
      setError(e);
      return false;
    }
  };
  const myRankIndex = me ? RANKS.indexOf(me.rank) : RANKS.length;

  return (
    <>
      {can('server_settings:edit') && <Registration />}
      <div className={s.row}>
        <span className={s.hint}>Ranks map to the permissions in the server config.</span>
        {can('users:create:any') && (
          <Button size="sm" variant="primary" onClick={() => setAdding((v) => !v)}>
            Add user
          </Button>
        )}
      </div>
      {adding && (
        <form
          className={s.addUser}
          onSubmit={(e) => {
            e.preventDefault();
            run(() => post('/users', { body: { name: name.trim(), password, rank } })).then((ok) => {
              if (ok) {
                setAdding(false);
                setName('');
                setPassword('');
              }
            });
          }}
        >
          <TextField label="Name" showLabel value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <TextField label="Password" showLabel type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <label className={s.field}>
            <span className={s.hint}>Rank</span>
            <Select value={rank} onChange={(e) => setRank(e.target.value as Rank)}>
              {RANKS.map((r) => (
                <option key={r} value={r}>
                  {RANK_LABEL[r]}
                </option>
              ))}
            </Select>
          </label>
          <Button type="submit" variant="primary" disabled={!name.trim() || !password}>
            Create
          </Button>
        </form>
      )}
      {users.isPending ? (
        <Spinner />
      ) : users.isError ? (
        <ErrorBox error={users.error} />
      ) : (
        users.data.map((u) => {
          const editable = u.name !== me?.name && can('users:edit:any:rank') && RANKS.indexOf(u.rank) >= myRankIndex;
          return (
            <div key={u.name} className={s.row}>
              <span className={s.profileSmall}>
                <span className={s.avatar}>{u.name.charAt(0).toUpperCase()}</span>
                <span className={s.rowText}>
                  <span className={s.rowTitle}>{u.name}</span>
                  <span className={s.hint}>
                    {u.uploadedItemCount} uploads · last seen {date(u.lastLoginTime)}
                  </span>
                </span>
              </span>
              <span className={s.rowControl}>
                {editable ? (
                  <Select aria-label={`Rank of ${u.name}`} value={u.rank} onChange={(e) => run(() => put(`/user/${seg(u.name)}`, { body: { version: u.version, rank: e.target.value } }))}>
                    {RANKS.slice(myRankIndex).map((r) => (
                      <option key={r} value={r}>
                        {RANK_LABEL[r]}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <span className={s.value}>{RANK_LABEL[u.rank]}</span>
                )}
                <UserMenu user={u} onReset={() => setDialog({ kind: 'reset', user: u })} onDelete={() => setDialog({ kind: 'delete', user: u })} />
              </span>
            </div>
          );
        })
      )}
      {error != null && <ErrorBox error={error} />}
      {dialog?.kind === 'reset' && <ResetPasswordDialog user={dialog.user} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'delete' && <DeleteUserDialog user={dialog.user} onClose={() => setDialog(null)} />}
    </>
  );
}

/** Who may create an account on the sign-in page, and with what rank. */
function Registration() {
  const settings = useServerSettings();
  const open = !!settings.data?.registration?.value;
  return (
    <>
      <ServerRow<boolean> k="registration" title="Let people create their own account" hint="The first account can always be created and becomes the administrator.">
        {({ value, save }) => <Switch aria-label="Let people create their own account" checked={!!value} onChange={(v) => void save(v)} />}
      </ServerRow>
      <ServerRow<Rank> k="default_rank" title="New accounts get" htmlFor="srv-default-rank" format={(v) => RANK_LABEL[v] ?? v}>
        {({ value, save }) => (
          <Select id="srv-default-rank" value={value} disabled={!open} onChange={(e) => void save(e.target.value as Rank)}>
            {REGISTRATION_RANKS.map((r) => (
              <option key={r} value={r}>
                {RANK_LABEL[r]}
              </option>
            ))}
          </Select>
        )}
      </ServerRow>
    </>
  );
}

/** ⋯ on a user row: Reset password… and Delete user…, for people you may manage. */
function UserMenu({ user, onReset, onDelete }: { user: User; onReset: () => void; onDelete: () => void }) {
  const can = useCan();
  const me = useMe().data;
  if (!canManage(me, user)) return null;
  const reset = can('users:edit:any:pass');
  const remove = can('users:delete:any');
  if (!reset && !remove) return null;
  return (
    <Popover
      align="right"
      trigger={({ open, toggle }) => (
        <IconButton label={`More for ${user.name}`} size="sm" aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
          <MoreHorizontal size={15} aria-hidden />
        </IconButton>
      )}
    >
      {(close) => (
        <Menu label={`Actions for ${user.name}`}>
          {reset && (
            <MenuItem
              onClick={() => {
                close();
                onReset();
              }}
            >
              Reset password…
            </MenuItem>
          )}
          {remove && (
            <MenuItem
              onClick={() => {
                close();
                onDelete();
              }}
            >
              Delete user…
            </MenuItem>
          )}
        </Menu>
      )}
    </Popover>
  );
}

function ResetPasswordDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const qc = useQueryClient();
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [copied, setCopied] = useState(false);
  const save = async () => {
    if (done) return onClose();
    setBusy(true);
    setError(null);
    try {
      await put(`/user/${seg(user.name)}`, { body: { version: user.version, password } });
      await qc.invalidateQueries({ queryKey: ['users'] });
      setDone(true);
      setShown(true);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    await navigator.clipboard.writeText(password);
    setCopied(true);
  };
  return (
    <Dialog
      title={`Set a new password for ${user.name}`}
      onClose={onClose}
      onSubmit={() => void save()}
      actions={
        done ? (
          <Button type="submit" variant="primary" autoFocus>
            Done
          </Button>
        ) : (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={!password || busy}>
              Save
            </Button>
          </>
        )
      }
    >
      {done ? (
        <p>
          Password changed. Give it to <strong>{user.name}</strong>; they can change it under Account. They are signed out everywhere.
        </p>
      ) : (
        <p>Saving signs {user.name} out on every device, so the old password and open browsers stop working.</p>
      )}
      <span className={s.parts}>
        <TextField
          label="New password"
          type={shown ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="New password"
          value={password}
          readOnly={done}
          onChange={(e) => {
            setPassword(e.target.value);
            setCopied(false);
          }}
          autoFocus
          style={{ width: 220 }}
        />
        {!done && (
          <Button
            size="sm"
            onClick={() => {
              setPassword(generatePassword());
              setShown(true);
              setCopied(false);
            }}
          >
            Generate
          </Button>
        )}
        {password && shown && (
          <Button size="sm" onClick={() => void copy()}>
            {copied ? 'Copied' : 'Copy'}
          </Button>
        )}
      </span>
      {error != null && <ErrorBox error={error} />}
    </Dialog>
  );
}

function DeleteUserDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const qc = useQueryClient();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const ok = deleteConfirmed(typed, user.name);
  const submit = async () => {
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await del(`/user/${seg(user.name)}`, { body: { version: user.version } });
      await qc.invalidateQueries({ queryKey: ['users'] });
      onClose();
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={`Delete ${user.name}?`}
      onClose={onClose}
      onSubmit={() => void submit()}
      actions={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="danger" disabled={!ok || busy}>
            Delete
          </Button>
        </>
      }
    >
      <p>
        Their items, folders and tags stay in the library. Items they added will show no uploader. Their sign-ins, practice sessions and drawings are deleted. This can't be undone.
      </p>
      <TextField label={`Type ${user.name} to confirm`} showLabel autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
      {error != null && <ErrorBox error={error} />}
    </Dialog>
  );
}
