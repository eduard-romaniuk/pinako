import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { register, signIn } from '@/api/auth';
import { usePublicInfo } from '@/api/queries';
import { useSession } from '@/api/session';
import { Button, ErrorBox, Spinner, TextField } from '@/components/ui';
import { LogoMark } from '@/shell/Logo';
import s from './SignIn.module.css';

export function SignInPage({ mode = 'sign-in' }: { mode?: 'sign-in' | 'register' }) {
  const session = useSession();
  const info = usePublicInfo();
  const qc = useQueryClient();
  const state = useLocation().state as { from?: string; note?: string } | null;
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const isRegister = mode === 'register';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (isRegister) await register(name, password, email || null);
      // nothing from whoever was signed in before
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'info' });
      await signIn(name, password, remember);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (session) return <Navigate to={state?.from ?? '/'} replace />;
  if (info.isPending || info.isError) {
    return <main className={s.page}>{info.isError ? <ErrorBox error={info.error} /> : <Spinner />}</main>;
  }
  const { firstAccount, registrationOpen } = info.data;
  if (firstAccount && !isRegister) return <Navigate to="/register" replace state={state} />;
  if (isRegister && !registrationOpen && !busy) return <Navigate to="/login" replace state={state} />;

  return (
    <main className={s.page}>
      <form className={s.card} onSubmit={submit}>
        <Brand name={info.data.config.name} />
        <h1 className="page-title">{firstAccount ? 'Create the first account' : isRegister ? 'Create an account' : 'Sign in'}</h1>
        {firstAccount && <p className={s.hint}>It becomes the administrator of this library.</p>}
        {state?.note && <p className={s.hint}>{state.note}</p>}
        {error != null && <ErrorBox error={error} />}
        <TextField label="User name" showLabel autoComplete="username" required value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        <div className={s.passwordField}>
          <TextField
            label="Password"
            showLabel
            type="password"
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {!isRegister && (
            <Link to="/forgot-password" className={s.forgot}>
              Forgot password?
            </Link>
          )}
        </div>
        {isRegister && (
          <TextField label="Email (optional, for password resets)" showLabel type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        )}
        <label className={s.check}>
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Stay signed in on this device
        </label>
        <Button variant="primary" type="submit" disabled={busy}>
          {isRegister ? 'Create account' : 'Sign in'}
        </Button>
        {!firstAccount && registrationOpen && (
          <div className={s.links}>
            <Link to={isRegister ? '/login' : '/register'} state={state}>
              {isRegister ? 'I already have an account' : 'Create an account'}
            </Link>
          </div>
        )}
      </form>
    </main>
  );
}

/** The library's mark and name on top of a sign-in card. */
export function Brand({ name }: { name: string }) {
  return (
    <div className={s.brand}>
      <LogoMark />
      <span className={s.brandName}>{name || 'Pinako'}</span>
    </div>
  );
}

/** The sign-in page's card, for the password reset pages. */
export function AuthCard({ children, onSubmit }: { children: ReactNode; onSubmit?: () => void }) {
  return (
    <main className={s.page}>
      <form
        className={s.card}
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit?.();
        }}
      >
        {children}
      </form>
    </main>
  );
}
