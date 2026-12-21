/** Building a session's run, and turning a finished one into what the history keeps. */
import type { NewSession, PracticeImage, PracticeSessionFull } from './api';
import { formatDuration } from './duration';
import { buildSlots, withDefaults, type PracticeSettings } from './plan';
import { arrange, randomFlips } from './queue';
import type { SessionResult } from './session';
import type { SessionRun } from './SessionScreen';

/** "Classic · 1 min", "Custom · Warm-up", "Relax", "Memory · Flash 30 sec". */
export function sessionTitle(settings: PracticeSettings, planName: string | undefined): string {
  if (settings.type === 'classic') return `Classic · ${formatDuration(settings.classic.seconds)}`;
  if (settings.type === 'custom') return planName ? `Custom · ${planName}` : 'Custom';
  if (settings.type === 'memory') return `Memory · ${settings.memory.mode === 'flash' ? 'Flash' : 'Progressive'} ${formatDuration(settings.memory.study)}`;
  return 'Relax';
}

/** The run a session plays: its slots, images and flips. */
export function makeRun(settings: PracticeSettings, images: PracticeImage[], planName: string | undefined): SessionRun {
  const slots = buildSlots(settings, images.length);
  const poses = slots.filter((x) => x.kind === 'pose').length;
  return { slots, images: arrange(images, poses, settings.random), flips: randomFlips(poses, settings.autoFlip), title: sessionTitle(settings, planName), settings, startedAt: new Date().toISOString() };
}

/**
 * A past session played again: the images it drew, in the same order and
 * flipped the same way, with the same times. Images whose items were deleted
 * are skipped. Null when none are left.
 */
export function runFromSession(session: PracticeSessionFull, images: Map<number, PracticeImage>, now = new Date()): SessionRun | null {
  const kept = session.poses.flatMap((pose) => {
    const image = pose.itemId === null ? undefined : images.get(pose.itemId);
    return image ? [{ image, flipped: pose.flipped }] : [];
  });
  if (!kept.length) return null;
  const stored = withDefaults(session.settings);
  // the poses that were not drawn are not played again, so the count is what was drawn
  const settings: PracticeSettings = {
    ...stored,
    classic: { ...stored.classic, count: kept.length },
    relax: { ...stored.relax, count: kept.length },
    memory: { ...stored.memory, count: kept.length },
    random: false,
    autoFlip: false,
  };
  const slots = buildSlots(settings, kept.length);
  const poses = slots.filter((x) => x.kind === 'pose').length;
  return {
    slots,
    images: arrange(kept.map((k) => k.image), poses, false),
    flips: Array.from({ length: poses }, (_, i) => kept[i % kept.length]!.flipped),
    title: session.title,
    settings,
    startedAt: now.toISOString(),
  };
}

/** What the server keeps of a session that ended with `result`. */
export function newSession(run: SessionRun, result: SessionResult, utcOffset = -new Date().getTimezoneOffset()): NewSession {
  return {
    startedAt: run.startedAt,
    utcOffset,
    type: run.settings.type,
    title: run.title,
    settings: run.settings,
    peeks: result.peeks,
    poses: result.drawn.map((d) => ({ itemId: run.images[d.pose]!.id, seconds: d.seconds, flipped: run.flips[d.pose] ?? false })),
  };
}
