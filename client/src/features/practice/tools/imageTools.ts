/**
 * The session's image tools as plain data: which tools are on, their
 * settings, and what that means for the image on screen. View only; nothing
 * here touches the stored file.
 */
import type { CSSProperties } from 'react';
import { matches, type KeyLike } from '@/lib/shortcuts';

/** Silhouette and Edges are drawn on a canvas and exclude each other. */
export type CanvasMode = 'silhouette' | 'edges';

export type GridKind = 'thirds' | 'golden' | 'custom';
export type GridColour = 'white' | 'black' | 'accent';

/** Which tools are on. Kept between poses, off at the start of a session. */
export interface ToolState {
  flipH: boolean;
  flipV: boolean;
  grayscale: boolean;
  blur: boolean;
  mode: CanvasMode | null;
  /** The light table: a see-through white layer over the image to trace on. */
  light: boolean;
  grid: boolean;
}

/** The tools' settings, remembered per browser. */
export interface ToolSettings {
  /** Blur radius in px, 1–30. */
  blur: number;
  /** Silhouette brightness threshold, 0–100 (%). */
  threshold: number;
  silhouetteInvert: boolean;
  /** Edge strength, 0–100 (%). */
  intensity: number;
  edgesInvert: boolean;
  gridKind: GridKind;
  /** Custom grid size, 1–12 each. */
  columns: number;
  rows: number;
  gridColour: GridColour;
  /** Grid line opacity, 10–100 (%). */
  gridOpacity: number;
  /** Light table opacity, 10–90 (%). */
  lightOpacity: number;
}

export const TOOLS_OFF: ToolState = { flipH: false, flipV: false, grayscale: false, blur: false, mode: null, light: false, grid: false };

export const DEFAULT_SETTINGS: ToolSettings = {
  blur: 8,
  threshold: 50,
  silhouetteInvert: false,
  intensity: 60,
  edgesInvert: false,
  gridKind: 'thirds',
  columns: 4,
  rows: 4,
  gridColour: 'white',
  gridOpacity: 55,
  lightOpacity: 60,
};

export const BLUR_MIN = 1;
export const BLUR_MAX = 30;
export const GRID_MAX = 12;

const clamp = (v: unknown, lo: number, hi: number, fallback: number) => {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : fallback;
  return Math.min(hi, Math.max(lo, n));
};
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T => (options.includes(v as T) ? (v as T) : fallback);

/** Settings read back from storage, with anything missing or out of range set to its default. */
export function cleanSettings(raw: unknown): ToolSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof ToolSettings, unknown>>;
  const d = DEFAULT_SETTINGS;
  return {
    blur: clamp(r.blur, BLUR_MIN, BLUR_MAX, d.blur),
    threshold: clamp(r.threshold, 0, 100, d.threshold),
    silhouetteInvert: typeof r.silhouetteInvert === 'boolean' ? r.silhouetteInvert : d.silhouetteInvert,
    intensity: clamp(r.intensity, 0, 100, d.intensity),
    edgesInvert: typeof r.edgesInvert === 'boolean' ? r.edgesInvert : d.edgesInvert,
    gridKind: oneOf(r.gridKind, ['thirds', 'golden', 'custom'] as const, d.gridKind),
    columns: clamp(r.columns, 1, GRID_MAX, d.columns),
    rows: clamp(r.rows, 1, GRID_MAX, d.rows),
    gridColour: oneOf(r.gridColour, ['white', 'black', 'accent'] as const, d.gridColour),
    gridOpacity: clamp(r.gridOpacity, 10, 100, d.gridOpacity),
    lightOpacity: clamp(r.lightOpacity, 10, 90, d.lightOpacity),
  };
}

export const isOff = (t: ToolState) => !t.flipH && !t.flipV && !t.grayscale && !t.blur && !t.mode && !t.light && !t.grid;

/** Turn a canvas mode on or off; turning one on turns the other off. */
export const toggleMode = (t: ToolState, mode: CanvasMode): ToolState => ({ ...t, mode: t.mode === mode ? null : mode });

const GOLDEN = 1 / ((1 + Math.sqrt(5)) / 2); // 0.618…

function lines(kind: GridKind, count: number): number[] {
  if (kind === 'thirds') return [1 / 3, 2 / 3];
  if (kind === 'golden') return [1 - GOLDEN, GOLDEN];
  return Array.from({ length: count - 1 }, (_, i) => (i + 1) / count);
}

/** Where the grid's lines go, as fractions of the image's width (x) and height (y). */
export function gridLines(s: ToolSettings): { x: number[]; y: number[] } {
  return { x: lines(s.gridKind, s.columns), y: lines(s.gridKind, s.rows) };
}

/**
 * The CSS for the image (or the canvas drawn from it). The H flip mirrors
 * whatever is shown, so it combines with the session's Auto-flip.
 */
export function imageStyle(t: ToolState, s: ToolSettings, autoFlip: boolean): CSSProperties {
  const h = t.flipH !== autoFlip;
  const filters: string[] = [];
  if (t.grayscale && !t.mode) filters.push('grayscale(1)');
  if (t.blur) filters.push(`blur(${s.blur}px)`);
  return {
    transform: h || t.flipV ? `scale(${h ? -1 : 1}, ${t.flipV ? -1 : 1})` : undefined,
    filter: filters.length ? filters.join(' ') : undefined,
  };
}

/** A guide line the person placed, at a fraction of the image's width (x) or height (y). */
export interface Guide {
  id: number;
  axis: 'x' | 'y';
  at: number;
}

/** How far past the image's edge a guide can be dragged before letting go removes it. */
export const GUIDE_OFF = 0.02;

/** A dragged guide's new place, or null when it was dragged off the image. */
export function dropGuide(at: number): number | null {
  if (at < -GUIDE_OFF || at > 1 + GUIDE_OFF) return null;
  return Math.min(1, Math.max(0, at));
}

/** The tool a key turns on or off, or 'reset'. */
export type ToolKey = 'flipH' | 'flipV' | 'grayscale' | 'blur' | 'silhouette' | 'edges' | 'light' | 'grid' | 'reset';

const TOOL_KEYS: ToolKey[] = ['flipH', 'flipV', 'grayscale', 'blur', 'silhouette', 'edges', 'light', 'grid', 'reset'];

/** The tool the user's key for it turns on or off (H, V, G, B, S, E, T, R and 0 by default). */
export function toolForKey(e: KeyLike): ToolKey | null {
  return TOOL_KEYS.find((t) => matches(e, `practice.${t}`)) ?? null;
}

/** The tool state after one tool is turned on or off. */
export function applyTool(t: ToolState, tool: ToolKey): ToolState {
  switch (tool) {
    case 'reset':
      return TOOLS_OFF;
    case 'silhouette':
    case 'edges':
      return toggleMode(t, tool);
    default:
      return { ...t, [tool]: !t[tool] };
  }
}
