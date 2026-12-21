/** The folders saved to most recently, newest first. */
const KEY = 'recentFolders';
export const RECENT_COUNT = 5;

export function pushRecent(list: readonly number[], id: number): number[] {
  return [id, ...list.filter((x) => x !== id)].slice(0, RECENT_COUNT);
}

export async function getRecent(): Promise<number[]> {
  const got = await chrome.storage.local.get(KEY);
  return Array.isArray(got[KEY]) ? (got[KEY] as number[]) : [];
}

export async function addRecent(id: number): Promise<void> {
  await chrome.storage.local.set({ [KEY]: pushRecent(await getRecent(), id) });
}
