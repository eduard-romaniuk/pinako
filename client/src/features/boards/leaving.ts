/**
 * Saves still on their way after a board was closed. Opening the same board
 * again waits for them, so it starts from what was just saved and not from
 * the copy before it (whose version the next save would be refused for).
 */
const leaving = new Map<number, Promise<void>>();

/** Note the last save of a board that is being closed. */
export function saveOnLeaving(id: number, save: Promise<unknown>): void {
  const done: Promise<void> = Promise.all([leaving.get(id), save])
    .catch(() => undefined)
    .then(() => {
      if (leaving.get(id) === done) leaving.delete(id);
    });
  leaving.set(id, done);
}

/** Resolves once nothing is left to save for the board; at once when nothing is. */
export const savedAfterLeaving = (id: number): Promise<void> => leaving.get(id) ?? Promise.resolve();
