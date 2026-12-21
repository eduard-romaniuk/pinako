import { useInfiniteQuery, useQuery, type QueryClient } from '@tanstack/react-query';
import { API_BASE, del, get, post, put, tokenHeader } from '@/api/client';
import { getSession } from '@/api/session';
import type { Item, Paged, Unpaged } from '@/api/types';
import type { PracticeSettings, SessionType, Step } from './plan';
import { withoutSort } from './source';

export interface PracticePlan {
  id: number;
  version: number;
  name: string;
  steps: Step[];
  creationTime: string;
  lastEditTime: string;
}

export const practiceKeys = {
  plans: ['practice', 'plans'] as const,
  preview: (query: string) => ['practice', 'preview', query] as const,
  /** Everything of the History tab, to refresh it after a session is saved or deleted. */
  history: ['practice', 'history'] as const,
  stats: (first: string, last: string) => ['practice', 'history', 'stats', first, last] as const,
  sessions: (first: string, last: string) => ['practice', 'history', 'sessions', first, last] as const,
  session: (id: number) => ['practice', 'history', 'session', id] as const,
  drawings: (itemId: number) => ['practice', 'history', 'drawings', itemId] as const,
  image: (itemId: number) => ['practice', 'image', itemId] as const,
};

/** The signed-in user's saved plans, by name. */
export function usePlans(enabled = true) {
  return useQuery({
    queryKey: practiceKeys.plans,
    enabled,
    queryFn: () => get<Unpaged<PracticePlan>>('/practice/plans').then((r) => r.results),
  });
}

export const invalidatePlans = (qc: QueryClient) => qc.invalidateQueries({ queryKey: practiceKeys.plans });
export const createPlan = (name: string, steps: Step[]) => post<PracticePlan>('/practice/plans', { body: { name, steps } });
export const updatePlan = (plan: Pick<PracticePlan, 'id' | 'version'>, patch: { name?: string; steps?: Step[] }) =>
  put<PracticePlan>(`/practice/plan/${plan.id}`, { body: { version: plan.version, ...patch } });
export const deletePlan = (plan: Pick<PracticePlan, 'id' | 'version'>) => del(`/practice/plan/${plan.id}`, { body: { version: plan.version } });

/** What a session needs of an item. */
export type PracticeImage = Pick<Item, 'id' | 'previewUrl' | 'thumbnailUrl' | 'mimeType' | 'canvasWidth' | 'canvasHeight'>;
const FIELDS = 'id,previewUrl,thumbnailUrl,mimeType,canvasWidth,canvasHeight';
const PAGE = 100;

/** A few random thumbnails of the source, for the start page. */
/** How many images the setup page's source preview shows. */
export const PREVIEW_COUNT = 12;

export function useSourcePreview(query: string | null) {
  return useQuery({
    queryKey: practiceKeys.preview(query ?? ''),
    enabled: query !== null,
    staleTime: Infinity,
    queryFn: ({ signal }) =>
      get<Paged<PracticeImage>>('/items/', { query: { query: `${withoutSort(query ?? '')} sort:random`.trim(), limit: PREVIEW_COUNT, fields: 'id,thumbnailUrl' }, signal }),
  });
}

/**
 * The source's images for a session. `needed` poses in random order take one
 * random pick when they fit in a page; otherwise the source is read in its
 * own order (all of it when random, so every image can come up). Items
 * with nothing to show (an art file without its flattened image) are left
 * out, and a random pick that lost some reads the whole source instead.
 */
export async function loadImages(
  query: string,
  needed: number,
  random: boolean,
  { signal, onProgress }: { signal?: AbortSignal; onProgress?: (loaded: number, total: number) => void } = {},
): Promise<PracticeImage[]> {
  const usable = (list: PracticeImage[]) => list.filter((i) => i.previewUrl);
  if (random && needed <= PAGE) {
    const page = await get<Paged<PracticeImage>>('/items/', {
      query: { query: `${withoutSort(query)} sort:random`.trim(), limit: needed, fields: FIELDS },
      signal,
    });
    const picked = usable(page.results);
    // some had nothing to show: read the whole source so others can stand in
    if (picked.length >= needed || page.total <= page.results.length) return picked;
  }
  const out: PracticeImage[] = [];
  let offset = 0;
  for (;;) {
    const page = await get<Paged<PracticeImage>>('/items/', { query: { query, offset, limit: PAGE, fields: FIELDS }, signal });
    out.push(...page.results);
    offset += page.results.length;
    onProgress?.(offset, page.total);
    if (!page.results.length || offset >= page.total || (!random && out.length >= needed)) break;
  }
  return usable(out);
}

/** A pose of a saved session; `itemId` and `thumbnailUrl` are null once the item is deleted. */
export interface SessionPose {
  position: number;
  itemId: number | null;
  thumbnailUrl: string | null;
  seconds: number;
  flipped: boolean;
}

/** A picture of what the user drew: of one pose, or a sketchbook page when `position` is null. */
export interface PracticeDrawing {
  id: number;
  sessionId: number;
  position: number | null;
  url: string;
  thumbnailUrl: string;
  width: number;
  height: number;
  creationTime: string;
}

/** A drawing of an item, with when it was drawn and whether the item was flipped. */
export interface ItemDrawing extends PracticeDrawing {
  startedAt: string;
  utcOffset: number;
  flipped: boolean;
}

interface SessionBase {
  id: number;
  startedAt: string;
  utcOffset: number;
  /** The local day it counts on, "2026-12-09". */
  day: string;
  type: SessionType;
  title: string;
  drawnSeconds: number;
  poseCount: number;
  /** Times the image was peeked at while drawing from memory. */
  peeks: number;
  /** All poses of a session, or only the first few in the list. */
  poses: SessionPose[];
}

export interface PracticeSessionSummary extends SessionBase {
  /** Poses with a drawing. */
  drawingCount: number;
  /** Sketchbook pages. */
  pageCount: number;
}

export interface PracticeSessionFull extends SessionBase {
  settings: PracticeSettings;
  /** Those of poses in order, then the sketchbook pages. */
  drawings: PracticeDrawing[];
}

export interface PracticeStats {
  days: { day: string; sessions: number; poses: number; seconds: number }[];
  sessions: number;
  poses: number;
  seconds: number;
  currentStreak: number;
  longestStreak: number;
}

export interface NewSession {
  startedAt: string;
  utcOffset: number;
  type: SessionType;
  title: string;
  settings: PracticeSettings;
  peeks: number;
  poses: { itemId: number; seconds: number; flipped: boolean }[];
}

/** Saves a session. `keepalive` lets the request finish while the page is closing. */
export function saveSession(session: NewSession, keepalive = false): Promise<PracticeSessionFull> {
  if (!keepalive) return post<PracticeSessionFull>('/practice/sessions', { body: session });
  const user = getSession();
  return fetch(API_BASE + '/practice/sessions', {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(user ? { Authorization: tokenHeader(user.user, user.token) } : {}) },
    body: JSON.stringify(session),
  }).then((r) => r.json());
}
export const deleteSession = (id: number) => del(`/practice/session/${id}`);
export const getPracticeSession = (id: number) => get<PracticeSessionFull>(`/practice/session/${id}`);

/** Adds the drawing of a pose (replacing the one it has), or a sketchbook page without a `position`. */
export const addDrawing = (sessionId: number, content: Blob, position: number | null) =>
  post<PracticeDrawing>(`/practice/session/${sessionId}/drawings`, { files: { content }, body: position === null ? {} : { position } });
export const replaceDrawing = (id: number, content: Blob) => put<PracticeDrawing>(`/practice/drawing/${id}`, { files: { content } });
/** Turns the picture 90 degrees clockwise. */
export const rotateDrawing = (id: number) => post<PracticeDrawing>(`/practice/drawing/${id}/rotate`);
export const deleteDrawing = (id: number) => del(`/practice/drawing/${id}`);

/** The user's drawings of one item from all sessions, oldest first. */
export function useItemDrawings(itemId: number | null) {
  return useQuery({
    queryKey: practiceKeys.drawings(itemId ?? 0),
    enabled: itemId !== null,
    queryFn: () => get<Unpaged<ItemDrawing>>('/practice/drawings', { query: { item: itemId } }).then((r) => r.results),
  });
}

/** The image of one item; null when it is no longer in the library. */
export function useItemImage(itemId: number | null) {
  return useQuery({
    queryKey: practiceKeys.image(itemId ?? 0),
    enabled: itemId !== null,
    queryFn: ({ signal }) => loadItemImages([itemId!], signal).then((images) => images.get(itemId!) ?? null),
  });
}

export function useStats(first: string, last: string, today: string) {
  return useQuery({
    queryKey: [...practiceKeys.stats(first, last), today],
    queryFn: () => get<PracticeStats>('/practice/stats', { query: { from: first, to: last, today } }),
  });
}

const SESSIONS_PAGE = 30;

/** The sessions of a period, newest first, a page at a time. */
export function useSessions(first: string, last: string) {
  return useInfiniteQuery({
    queryKey: practiceKeys.sessions(first, last),
    initialPageParam: 0,
    queryFn: ({ pageParam }) => get<Paged<PracticeSessionSummary>>('/practice/sessions', { query: { from: first, to: last, offset: pageParam, limit: SESSIONS_PAGE } }),
    getNextPageParam: (last) => (last.offset + last.results.length < last.total ? last.offset + last.results.length : undefined),
  });
}

/** The images of a saved session's poses, by item id (items that are gone are left out). */
export async function loadItemImages(ids: number[], signal?: AbortSignal): Promise<Map<number, PracticeImage>> {
  const out = new Map<number, PracticeImage>();
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += PAGE) {
    const chunk = unique.slice(i, i + PAGE);
    const page = await get<Paged<PracticeImage>>('/items/', { query: { query: `id:${chunk.join(',')}`, limit: PAGE, fields: FIELDS }, signal });
    for (const item of page.results) out.set(item.id, item);
  }
  return out;
}
