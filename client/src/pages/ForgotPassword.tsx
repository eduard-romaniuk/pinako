import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { requestPasswordReset } from '@/api/auth';
import { usePublicInfo } from '@/api/queries';
import { useSession } from '@/api/session';
import { Button, ErrorBox, Spinner, TextField } from '@/components/ui';
import { forgotView, lifetimeText, resendLeft } from './passwordReset';
import { AuthCard, Brand } from './SignIn';
import s from './SignIn.module.css';

/** "Forgot password?": mail a link to set a new password. */
export function ForgotPasswordPage() {
  const session = useSession();
  const info = usePublicInfo();
  const [name, setName] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [now, setNow] = useState(Date.now());
  const left = resendLeft(sentAt, now);
  useEffect(() => {
    if (!left) return;
    const t = window.setTimeout(() => setNow(Date.now()), 1000);
    return () => window.clearTimeout(t);
  }, [left, now]);

  if (session) return <Navigate to="/" replace />;
  if (info.isPending || info.isError) {
    return <main className={s.page}>{info.isError ? <ErrorBox error={info.error} /> : <Spinner />}</main>;
  }
  const cfg = info.data.config;

  async function send(who: string) {
    setBusy(true);
    setError(null);
    try {
      await requestPasswordReset(who);
      setSentTo(who);
      setSentAt(Date.now());
      setNow(Date.now());
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const back = (
    <div className={s.links}>
      <Link to="/login">Back to sign in</Link>
    </div>
  );
  const view = forgotView(cfg.canSendMails, sentTo);

  if (view === 'mail-off') {
    return (
      <AuthCard>
        <Brand name={cfg.name} />
        <h1 className="page-title">Reset your password</h1>
        <p className={s.text}>This library can't send emails, so passwords are reset by an administrator.</p>
        {cfg.contactEmail && (
          <p className={s.text}>
            Ask your administrator: <a href={`mailto:${cfg.contactEmail}`}>{cfg.contactEmail}</a>
          </p>
        )}
        {back}
      </AuthCard>
    );
  }

  if (view === 'sent') {
    return (
      <AuthCard onSubmit={() => sentTo != null && void send(sentTo)}>
        <span className={s.mailIcon} aria-hidden>
          ✉
        </span>
        <h1 className="page-title">Check your email</h1>
        {error != null && <ErrorBox error={error} />}
        <p className={s.text}>
          If <strong>{sentTo}</strong> has an email address, a link is on its way. It works for {lifetimeText(cfg.passwordResetExpiry)} and only once.
        </p>
        <p className={s.small}>No email? Ask your administrator to reset your password.</p>
        <Button type="submit" disabled={busy || left > 0}>
          {left > 0 ? `Send again in ${left} s` : 'Send again'}
        </Button>
        {back}
      </AuthCard>
    );
  }

  return (
    <AuthCard onSubmit={() => name.trim() && void send(name.trim())}>
      <Brand name={cfg.name} />
      <h1 className="page-title">Reset your password</h1>
      <p className={s.text}>Enter your user name or email. We'll send a link to set a new password.</p>
      {error != null && <ErrorBox error={error} />}
      <TextField label="User name or email" showLabel autoComplete="username" required value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      <Button variant="primary" type="submit" disabled={busy || !name.trim()}>
        Send link
      </Button>
      {back}
    </AuthCard>
  );
}
