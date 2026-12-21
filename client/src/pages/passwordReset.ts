/** Seconds before "Send again" works; the server mails once a minute. */
export const RESEND_AFTER = 60;

export type ForgotView = 'mail-off' | 'form' | 'sent';

/** What the Forgot password page shows. */
export function forgotView(canSendMails: boolean, sentTo: string | null): ForgotView {
  if (!canSendMails) return 'mail-off';
  return sentTo == null ? 'form' : 'sent';
}

export type ResetView = 'checking' | 'form' | 'expired';

/** What the Set a new password page shows, from checking its link. */
export function resetView(check: { isPending: boolean; isError: boolean }): ResetView {
  if (check.isError) return 'expired';
  return check.isPending ? 'checking' : 'form';
}

/** Seconds until "Send again" works, from when the last link was sent. */
export function resendLeft(sentAt: number | null, now = Date.now()): number {
  if (sentAt == null) return 0;
  return Math.max(0, Math.ceil(RESEND_AFTER - (now - sentAt) / 1000));
}

/** Why the new password can't be saved yet, or null. */
export function newPasswordProblem(password: string, repeat: string, regex: string): string | null {
  if (!password) return 'Type a new password.';
  try {
    if (regex && !new RegExp(regex).test(password)) return "This password doesn't meet the server's rules.";
  } catch {
    // a pattern the browser can't read: the server checks it
  }
  if (password !== repeat) return "The passwords don't match.";
  return null;
}

/** "1 hour", "30 minutes": how long a reset link works. */
export function lifetimeText(seconds: number): string {
  if (seconds % 3600 === 0) return seconds === 3600 ? '1 hour' : `${seconds / 3600} hours`;
  const mins = Math.round(seconds / 60);
  return mins === 1 ? '1 minute' : `${mins} minutes`;
}
