import { getSession, setSession, type Session } from './session';

export const API_BASE = '/api';

/** An error returned by the API, with its name, e.g. `ItemNotFoundError`. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly name: string,
    readonly title: string,
    description: string,
    /** The whole error body, with any extra fields (e.g. `key` for server settings). */
    readonly extra: Record<string, unknown> = {},
  ) {
    super(description || title || name);
  }
}

/** A revoked or expired token: the sign-in page shows, unless someone signed in again meanwhile. */
function dropSession(used: Session | null) {
  if (getSession()?.token === used?.token) setSession(null);
}

const b64 = (s: string) => btoa(String.fromCodePoint(...new TextEncoder().encode(s)));

export function tokenHeader(user: string, token: string) {
  return 'Token ' + b64(`${user}:${token}`);
}

export function basicHeader(user: string, password: string) {
  return 'Basic ' + b64(`${user}:${password}`);
}

export interface RequestOptions {
  /** JSON body, or the `metadata` part when `files` are given. */
  body?: unknown;
  /** Files to send as multipart parts, keyed by the API's file name. */
  files?: Record<string, Blob>;
  /** Override the Authorization header (e.g. Basic auth when signing in). */
  auth?: string | null;
  signal?: AbortSignal;
  query?: Record<string, string | number | undefined | null>;
}

const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

export async function api<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
  const url = new URL(API_BASE + path, window.location.origin);
  for (const [k, v] of Object.entries(opts.query ?? {})) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }
  // The server counts days in date filters (`date:today`) in this time zone.
  const headers: Record<string, string> = { Accept: 'application/json', 'X-Timezone': TIME_ZONE };
  const session = getSession();
  if (opts.auth !== undefined) {
    if (opts.auth) headers.Authorization = opts.auth;
  } else if (session) {
    headers.Authorization = tokenHeader(session.user, session.token);
  }

  let body: BodyInit | undefined;
  if (opts.files && Object.keys(opts.files).length) {
    const form = new FormData();
    for (const [name, blob] of Object.entries(opts.files)) form.append(name, blob);
    if (opts.body !== undefined) form.append('metadata', new Blob([JSON.stringify(opts.body)], { type: 'application/json' }));
    body = form;
  } else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }

  const res = await fetch(url, { method, headers, body, signal: opts.signal });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const e = (data ?? {}) as { name?: string; title?: string; description?: string };
    if (res.status === 401 && opts.auth === undefined) dropSession(session);
    throw new ApiError(res.status, e.name ?? 'HttpError', e.title ?? res.statusText, e.description ?? text.slice(0, 200), (data ?? {}) as Record<string, unknown>);
  }
  return data as T;
}

export const get = <T>(path: string, opts?: RequestOptions) => api<T>('GET', path, opts);
export const post = <T>(path: string, opts?: RequestOptions) => api<T>('POST', path, opts);
export const put = <T>(path: string, opts?: RequestOptions) => api<T>('PUT', path, opts);
export const patch = <T>(path: string, opts?: RequestOptions) => api<T>('PATCH', path, opts);
export const del = <T>(path: string, opts?: RequestOptions) => api<T>('DELETE', path, opts);

/** Encode one path segment (user and tag names can hold any character). */
export const seg = (s: string) => encodeURIComponent(s);

/**
 * Multipart POST with upload progress (fetch can't report it). `onProgress`
 * gets 0 to 1.
 */
export function postWithProgress<T>(
  path: string,
  files: Record<string, Blob>,
  body: unknown,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', API_BASE + path);
    xhr.setRequestHeader('Accept', 'application/json');
    const session = getSession();
    if (session) xhr.setRequestHeader('Authorization', tokenHeader(session.user, session.token));
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let data: { name?: string; title?: string; description?: string } | null = null;
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as T);
      else {
        if (xhr.status === 401) dropSession(session);
        reject(new ApiError(xhr.status, data?.name ?? 'HttpError', data?.title ?? xhr.statusText, data?.description ?? ''));
      }
    };
    xhr.onerror = () => reject(new ApiError(0, 'NetworkError', 'Network error', 'The upload failed. Check your connection.'));
    xhr.onabort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal?.addEventListener('abort', () => xhr.abort());
    const form = new FormData();
    for (const [name, blob] of Object.entries(files)) form.append(name, blob);
    if (body !== undefined) form.append('metadata', new Blob([JSON.stringify(body)], { type: 'application/json' }));
    xhr.send(form);
  });
}
