import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { checkResetToken, finishPasswordReset, signIn } from '@/api/auth';
import { usePublicInfo } from '@/api/queries';
import { Button, ErrorBox, Spinner, TextField } from '@/components/ui';
import { lifetimeText, newPasswordProblem, resetView } from './passwordReset';
import { AuthCard, Brand } from './SignIn';
import s from './SignIn.module.css';

/** The link from the reset email: pick a new password and sign in. */
export function ResetPasswordPage() {
  const { token = '' } = useParams();
  const info = usePublicInfo();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const check = useQuery({ queryKey: ['password-reset', token], queryFn: () => checkResetToken(token), retry: false, staleTime: Infinity });
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [tried, setTried] = useState(false);

  if (info.isPending || info.isError) {
    return <main className={s.page}>{info.isError ? <ErrorBox error={info.error} /> : <Spinner />}</main>;
  }
  const cfg = info.data.config;
  const view = resetView(check);

  if (view === 'checking') return <main className={s.page}><Spinner /></main>;
  if (view === 'expired') {
    return (
      <AuthCard onSubmit={() => navigate('/forgot-password')}>
        <h1 className="page-title">This link has expired</h1>
        <p className={s.expired}>Reset links work for {lifetimeText(cfg.passwordResetExpiry)} and only once.</p>
        <Button variant="primary" type="submit">
          Send a new link
        </Button>
        <div className={s.links}>
          <Link to="/login">Back to sign in</Link>
        </div>
      </AuthCard>
    );
  }

  const user = check.data!.user;
  const problem = newPasswordProblem(password, repeat, cfg.passwordRegex);

  async function save() {
    setTried(true);
    if (problem) return;
    setBusy(true);
    setError(null);
    try {
      const done = await finishPasswordReset(token, password);
      // nothing from whoever was signed in before on this device
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'info' });
      await signIn(done.user, password, true);
      navigate('/', { replace: true });
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  }

  return (
    <AuthCard onSubmit={() => void save()}>
      <Brand name={cfg.name} />
      <h1 className="page-title">Set a new password</h1>
      <p className={s.text}>
        For <strong>{user}</strong>.
      </p>
      {error != null && <ErrorBox error={error} />}
      <input type="text" autoComplete="username" value={user} readOnly hidden />
      <TextField label="New password" showLabel type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
      <TextField label="Repeat new password" showLabel type="password" autoComplete="new-password" required value={repeat} onChange={(e) => setRepeat(e.target.value)} />
      {tried && problem ? <p className={s.expired}>{problem}</p> : <p className={s.small}>You'll be signed out on all other devices.</p>}
      <Button variant="primary" type="submit" disabled={busy}>
        Save and sign in
      </Button>
    </AuthCard>
  );
}
