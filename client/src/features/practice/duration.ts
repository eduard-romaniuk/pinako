/**
 * Times in drawing practice are whole seconds. Fields take "30s", "1:30",
 * "2 min", "0.5" (a bare number is minutes), "1h 30m" and so on.
 */

const UNIT: Record<string, number> = { h: 3600, hr: 3600, hour: 3600, hours: 3600, hrs: 3600, m: 60, min: 60, mins: 60, minute: 60, minutes: 60, s: 1, sec: 1, secs: 1, second: 1, seconds: 1 };

/** Seconds in a typed time, or null when it can't be read or is not above zero. */
export function parseDuration(text: string): number | null {
  const t = text.trim().toLowerCase().replace(',', '.');
  if (!t) return null;
  let seconds: number;
  const clock = /^(\d+):([0-5]?\d)(?::([0-5]?\d))?$/.exec(t);
  if (clock) {
    const [a, b, c] = [Number(clock[1]), Number(clock[2]), clock[3] === undefined ? null : Number(clock[3])];
    seconds = c === null ? a * 60 + b : a * 3600 + b * 60 + c;
  } else if (/^\d+(\.\d+)?$/.test(t)) {
    seconds = Number(t) * 60;
  } else {
    const parts = t.replace(/\s+/g, '').match(/\d+(?:\.\d+)?[a-z]+/g);
    if (!parts || parts.join('') !== t.replace(/\s+/g, '')) return null;
    seconds = 0;
    for (const p of parts) {
      const m = /^(\d+(?:\.\d+)?)([a-z]+)$/.exec(p)!;
      const unit = UNIT[m[2]!];
      if (!unit) return null;
      seconds += Number(m[1]) * unit;
    }
  }
  seconds = Math.round(seconds);
  return seconds > 0 ? seconds : null;
}

/** "30 sec", "2 min", "1 min 30 sec", "1 hr 15 min". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} sec`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = s % 60;
  const parts: string[] = [];
  if (h) parts.push(`${h} hr`);
  if (m) parts.push(`${m} min`);
  if (rest) parts.push(`${rest} sec`);
  return parts.join(' ');
}

/** A total, rounded to whole minutes once it is a minute or more: "45 sec", "36 min", "1 hr 12 min". */
export function formatTotal(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} sec`;
  return formatDuration(Math.round(s / 60) * 60);
}

/** The big timer: "0:23", "12:05", "1:05:00". */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
