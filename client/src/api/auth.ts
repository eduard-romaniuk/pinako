import { basicHeader, del, get, post, seg, tokenHeader } from './client';
import { accountPrefs } from '@/lib/accountPrefs';
import { getSession, isRemembered, setSession } from './session';
import type { User, UserToken } from './types';

export async function signIn(user: string, password: string, remember: boolean) {
  const token = await post<UserToken>(`/user-token/${seg(user)}`, {
    auth: basicHeader(user, password),
    body: { enabled: true, note: 'Pinako web client' },
  });
  // Use the canonical name the server returns (sign-in is case-insensitive).
  setSession({ user: token.user.name, token: token.token, tokenVersion: token.version }, remember);
  await get<User>(`/user/${seg(token.user.name)}`, { query: { 'bump-login': 'true' } });
}

export async function signOut() {
  // changes still waiting to be sent need the session
  await accountPrefs()?.flush();
  const s = getSession();
  setSession(null);
  if (!s) return;
  // The sign-in is forgotten here even if the server can't be reached.
  await Promise.allSettled([
    del(`/user-token/${seg(s.user)}/${seg(s.token)}`, {
      auth: tokenHeader(s.user, s.token),
      body: { version: s.tokenVersion },
    }),
    del('/file-access', { auth: null }),
  ]);
}

/**
 * Let this browser load image files: image tags can't send the API token,
 * so the server puts it in a cookie that opens files and nothing else.
 */
export const openFiles = () => post<object>('/file-access', { body: { remember: isRemembered() } });

export async function register(name: string, password: string, email: string | null) {
  await post<User>('/users/', { auth: null, body: { name, password, email: email || undefined } });
}

/** Mail a reset link; the server answers the same for every name. */
export const requestPasswordReset = (user: string) => post<object>('/password-reset', { auth: null, body: { user } });

/** Whose account a reset link is for; fails when it expired or was used. */
export const checkResetToken = (token: string) => get<{ user: string }>(`/password-reset/${seg(token)}`, { auth: null });

/** Set the new password from a reset link; the caller signs in after. */
export const finishPasswordReset = (token: string, password: string) =>
  post<{ user: string }>(`/password-reset/${seg(token)}`, { auth: null, body: { password } });
