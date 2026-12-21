/*
 * Filter changes show at once, before the address catches up. Clicks in
 * quick succession then build on each other instead of on the older address,
 * which could otherwise flip an excluded tag back to included.
 */

export type PendingFilters = {
  /** The page the change was made on; another page ignores it. */
  path: string;
  /** The filter tokens to show until the address has them. */
  tokens: string[];
  /** The searches (`q`) these changes asked for, oldest first. */
  qs: string[];
};

/** Record a change: `nextQ` is the search it writes, `q` the one in the address now. */
export function addPending(pending: PendingFilters | null, path: string, tokens: string[], nextQ: string, q: string): PendingFilters | null {
  if (nextQ === q && !pending) return null;
  return { path, tokens, qs: [...(pending?.qs ?? []), nextQ] };
}

/**
 * The address moved to `q`: drop the pending change once the last one
 * arrived, or when the address moved somewhere these changes never asked
 * for (back, Reset, a typed search).
 */
export function settlePending(pending: PendingFilters | null, q: string): PendingFilters | null {
  if (!pending) return null;
  return pending.qs.at(-1) === q || !pending.qs.includes(q) ? null : pending;
}
