import type { Connection } from './connection';

/** The note the extension gives its sign-in; Pinako's device list shows it as the browser extension. */
export const TOKEN_NOTE = 'Pinako browser extension';

/** An error Pinako answered with. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly name: string,
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/** Pinako didn't answer at all (offline, wrong address, Pinako stopped). */
export class UnreachableError extends Error {
  constructor() {
    super("Pinako can't be reached.");
    this.name = 'UnreachableError';
  }
}

const b64 = (s: string) => btoa(String.fromCodePoint(...new TextEncoder().encode(s)));

export const tokenHeader = (user: string, token: string) => 'Token ' + b64(`${user}:${token}`);
export const basicHeader = (user: string, password: string) => 'Basic ' + b64(`${user}:${password}`);

export interface RequestOptions {
  body?: unknown;
  files?: Record<string, Blob>;
  query?: Record<string, string | number | undefined>;
  auth?: string;
  signal?: AbortSignal;
}

export type Fetcher = typeof fetch;

export async function request<T>(
  origin: string,
  method: string,
  path: string,
  opts: RequestOptions = {},
  fetcher: Fetcher = fetch,
): Promise<T> {
  const url = new URL(origin + '/api' + path);
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (opts.auth) headers.Authorization = opts.auth;
  let body: BodyInit | undefined;
  if (opts.files) {
    const form = new FormData();
    if (opts.body !== undefined) form.append('metadata', new Blob([JSON.stringify(opts.body)], { type: 'application/json' }));
    for (const [name, file] of Object.entries(opts.files)) form.append(name, file);
    body = form;
  } else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  let res: Response;
  try {
    res = await fetcher(url, { method, headers, body, signal: opts.signal, credentials: 'omit' });
  } catch (ex) {
    if ((ex as Error)?.name === 'AbortError') throw ex;
    throw new UnreachableError();
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // nginx error pages and the like
  }
  if (!res.ok) {
    const err = (data ?? {}) as Record<string, unknown>;
    if (res.status >= 502 && !err.name) throw new UnreachableError();
    throw new ApiError(res.status, String(err.name ?? 'HttpError'), String(err.description || err.title || `Pinako answered ${res.status}.`), err);
  }
  return data as T;
}

/** A request as the signed-in user. */
export function call<T>(c: Connection, method: string, path: string, opts: RequestOptions = {}, fetcher?: Fetcher): Promise<T> {
  return request<T>(c.origin, method, path, { ...opts, auth: tokenHeader(c.user, c.token) }, fetcher);
}

/** Sign in with a password and keep only the new token. */
export async function signIn(origin: string, user: string, password: string): Promise<Connection> {
  const made = await request<{ token: string; version: number; user: { name: string } }>(origin, 'POST', `/user-token/${encodeURIComponent(user)}`, {
    body: { enabled: true, note: TOKEN_NOTE },
    auth: basicHeader(user, password),
  });
  return { origin, user: made.user?.name ?? user, token: made.token, tokenVersion: made.version };
}

export async function signOut(c: Connection): Promise<void> {
  try {
    await call(c, 'DELETE', `/user-token/${encodeURIComponent(c.user)}/${encodeURIComponent(c.token)}`, { body: { version: c.tokenVersion } });
  } catch {
    // already ended, or Pinako is away: forgetting the token is enough
  }
}

export interface MicroItem {
  id: number;
  name: string | null;
  thumbnailUrl: string;
  creationTime: string;
  folders: { id: number; name: string }[];
  inbox: boolean;
  trashedTime: string | null;
  tagCount: number;
}

/** A save from the browser: its progress, and its result once done. */
export interface FromBrowserResult {
  job: string | null;
  done: boolean;
  found: number;
  checked: number;
  items?: MicroItem[];
  alreadySaved?: MicroItem[];
  sameFile?: boolean;
  failed?: number;
  smallCopy?: boolean;
  /** The page has more images: send again from this one. */
  next?: number | null;
  stopped?: boolean;
}

export interface FolderInfo {
  id: number;
  parent: number | null;
  kind: 'folder' | 'smart';
  name: string;
  position: number;
}

export interface TagSuggestion {
  names: string[];
  type?: string;
  matchedName: string;
}

export const itemUrl = (c: Connection, id: number) => `${c.origin}/item/${id}`;
