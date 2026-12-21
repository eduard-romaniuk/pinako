/**
 * Session settings and the plan they make: the list of slots a session
 * steps through, each a pose (an image for some time) or a break.
 */

export type SessionType = 'classic' | 'custom' | 'relax' | 'memory';

/** Flash: the image shows, then hides. Progressive: it blurs away, then hides. */
export type MemoryMode = 'flash' | 'progressive';

export interface MemorySettings {
  mode: MemoryMode;
  /** Seconds the image shows before it hides. */
  study: number;
  /** Seconds to draw from memory, or null for no limit (press next when done). */
  draw: number | null;
  count: PoseCount;
  /** Show the image again after drawing, to compare. */
  compare: boolean;
  /** Holding Q while drawing shows the image; each peek is counted. */
  peek: boolean;
}

/** One row of a Custom plan; the server stores these as they are. */
export type Step = { type: 'poses'; count: number; seconds: number } | { type: 'break'; seconds: number };

/** A number of poses, or every image of the source. */
export type PoseCount = number | 'all';

export interface PracticeSettings {
  type: SessionType;
  classic: { seconds: number; count: PoseCount };
  /** `planId` is the saved plan the steps came from, if any. */
  custom: { steps: Step[]; planId: number | null };
  relax: { count: PoseCount };
  memory: MemorySettings;
  random: boolean;
  autoFlip: boolean;
}

export const CLASSIC_PRESETS = [30, 45, 60, 120, 300, 600];
export const STUDY_PRESETS = [10, 20, 30, 60];

export const DEFAULT_STEPS: Step[] = [
  { type: 'poses', count: 10, seconds: 30 },
  { type: 'poses', count: 5, seconds: 120 },
  { type: 'break', seconds: 120 },
  { type: 'poses', count: 3, seconds: 300 },
  { type: 'poses', count: 1, seconds: 600 },
];

export const DEFAULT_SETTINGS: PracticeSettings = {
  type: 'classic',
  classic: { seconds: 60, count: 20 },
  custom: { steps: DEFAULT_STEPS, planId: null },
  relax: { count: 20 },
  memory: { mode: 'flash', study: 30, draw: 120, count: 10, compare: true, peek: true },
  random: true,
  autoFlip: false,
};

/** Stored settings from an older version may miss newer fields. */
export const withDefaults = (stored: PracticeSettings): PracticeSettings => ({
  ...DEFAULT_SETTINGS,
  ...stored,
  classic: { ...DEFAULT_SETTINGS.classic, ...stored.classic },
  custom: { ...DEFAULT_SETTINGS.custom, ...stored.custom },
  relax: { ...DEFAULT_SETTINGS.relax, ...stored.relax },
  memory: { ...DEFAULT_SETTINGS.memory, ...stored.memory },
});

/** The most poses one session can have. */
export const MAX_POSES = 1000;

/** Which Custom step a pose belongs to, for the "Step 2 · 5 × 2 min" label. */
export interface StepInfo {
  /** 1-based, counting pose steps only. */
  number: number;
  count: number;
  seconds: number;
}

/** A memory pose: studied for `study` seconds before its drawing time. */
export interface MemoryInfo {
  mode: MemoryMode;
  study: number;
  /** The image shows again after drawing until the next pose is asked for. */
  compare: boolean;
}

export type Slot =
  /**
   * `seconds` null: no timer (Relax, memory with no limit). `pose` counts
   * poses from 0. For a memory pose `seconds` is the drawing time.
   */
  | { kind: 'pose'; seconds: number | null; pose: number; step?: StepInfo; memory?: MemoryInfo }
  | { kind: 'break'; seconds: number };

export type PoseSlot = Extract<Slot, { kind: 'pose' }>;

const resolve = (count: PoseCount, available: number) => Math.min(MAX_POSES, count === 'all' ? available : count);

/** The slots of a session over a source of `available` images. */
export function buildSlots(settings: PracticeSettings, available: number): Slot[] {
  const slots: Slot[] = [];
  let pose = 0;
  const poses = (n: number, seconds: number | null, step?: StepInfo, memory?: MemoryInfo) => {
    for (let i = 0; i < n && pose < MAX_POSES; i++) slots.push({ kind: 'pose', seconds, pose: pose++, ...(step && { step }), ...(memory && { memory }) });
  };
  if (settings.type === 'classic') poses(resolve(settings.classic.count, available), settings.classic.seconds);
  else if (settings.type === 'relax') poses(resolve(settings.relax.count, available), null);
  else if (settings.type === 'memory') {
    const m = settings.memory;
    poses(resolve(m.count, available), m.draw, undefined, { mode: m.mode, study: m.study, compare: m.compare });
  }
  else {
    let number = 0;
    for (const step of settings.custom.steps) {
      if (step.type === 'break') slots.push({ kind: 'break', seconds: step.seconds });
      else {
        number++;
        poses(step.count, step.seconds, { number, count: step.count, seconds: step.seconds });
      }
    }
  }
  // a break with no pose after it would only make the session end later
  while (slots.at(-1)?.kind === 'break') slots.pop();
  return slots;
}

export interface PlanSummary {
  poses: number;
  breaks: number;
  /** null when a pose has no timer. */
  seconds: number | null;
}

export function summarize(slots: Slot[]): PlanSummary {
  let poses = 0;
  let breaks = 0;
  let seconds: number | null = 0;
  for (const slot of slots) {
    if (slot.kind === 'pose') poses++;
    else breaks++;
    if (seconds !== null) seconds = slot.seconds === null ? null : seconds + slot.seconds + (slot.kind === 'pose' ? (slot.memory?.study ?? 0) : 0);
  }
  return { poses, breaks, seconds };
}

/** Steps as the server takes them: whole numbers in range. */
export function cleanSteps(steps: Step[]): Step[] {
  return steps.map((s) =>
    s.type === 'break'
      ? { type: 'break', seconds: Math.max(1, Math.round(s.seconds)) }
      : { type: 'poses', count: Math.max(1, Math.min(MAX_POSES, Math.round(s.count))), seconds: Math.max(1, Math.round(s.seconds)) },
  );
}

export const sameSteps = (a: Step[], b: Step[]) => JSON.stringify(cleanSteps(a)) === JSON.stringify(cleanSteps(b));

/** Move the entry at `from` so it ends up at `to`. */
export function moveStep<T>(list: T[], from: number, to: number): T[] {
  if (from === to) return list;
  const out = [...list];
  const [moved] = out.splice(from, 1);
  out.splice(to, 0, moved!);
  return out;
}
