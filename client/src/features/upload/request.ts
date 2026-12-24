import { ApiError } from '@/api/client';

/*
 * Requests that notice when the phone cut them off. Locked, or behind another
 * app, Chrome stops the page after a while and the connection dies; not every
 * such request ends by itself, so after coming back the ones that stay silent
 * are given up.
 */

/** How long (ms) a request may stay silent after the page was hidden. */
const SILENCE = 60_000;

const checks = new Set<() => void>();
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checks.forEach((c) => c());
  });
}

/** Runs a request; `alive` is to be called when it moves on. */
export async function guarded<T>(run: (signal: AbortSignal, alive: () => void) => Promise<T>, silence = SILENCE): Promise<T> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const check = () => {
    clearTimeout(timer);
    timer = setTimeout(() => stop.abort(), silence);
  };
  checks.add(check);
  try {
    return await run(stop.signal, () => {
      if (timer !== undefined) check();
    });
  } finally {
    checks.delete(check);
    clearTimeout(timer);
  }
}

/** Whether a request ended without an answer, rather than with a refusal: what was sent may still be good. */
export const isCutOff = (e: unknown) => (e instanceof ApiError ? e.status === 0 : e instanceof TypeError || (e instanceof DOMException && e.name === 'AbortError'));

/** Why an entry failed, for its row. */
export const reasonOf = (e: unknown) => (isCutOff(e) ? 'The connection was lost before this finished.' : e instanceof Error ? e.message : String(e));
