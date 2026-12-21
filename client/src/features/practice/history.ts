/**
 * The maths of the History tab: periods, heatmap cells and labels. Days are
 * local calendar days written "2026-12-09", the same as the server's `day`.
 */
import { formatTotal } from './duration';

export type Period = 'year' | 'month' | 'week';

const pad = (n: number) => String(n).padStart(2, '0');

/** A date as "2026-12-09" in local time. */
export const toDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The local date of a "2026-12-09". */
export function fromDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y!, m! - 1, d!);
}

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Monday is the first day of the week; 0 for Monday to 6 for Sunday. */
export const weekday = (d: Date) => (d.getDay() + 6) % 7;

/** The first and last day of the period that holds `anchor`. */
export function periodRange(period: Period, anchor: Date): { first: Date; last: Date } {
  if (period === 'year') return { first: new Date(anchor.getFullYear(), 0, 1), last: new Date(anchor.getFullYear(), 11, 31) };
  if (period === 'month') return { first: new Date(anchor.getFullYear(), anchor.getMonth(), 1), last: new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0) };
  const first = addDays(anchor, -weekday(anchor));
  return { first, last: addDays(first, 6) };
}

/** A day in the previous (-1) or next (1) period. */
export function shiftPeriod(period: Period, anchor: Date, direction: -1 | 1): Date {
  if (period === 'year') return new Date(anchor.getFullYear() + direction, 0, 1);
  if (period === 'month') return new Date(anchor.getFullYear(), anchor.getMonth() + direction, 1);
  return addDays(periodRange('week', anchor).first, 7 * direction);
}

/** Whether the period of `anchor` is the one that holds `today`. */
export const isCurrent = (period: Period, anchor: Date, today: Date) => periodRange(period, anchor).first.getTime() === periodRange(period, today).first.getTime();

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** "2026", "December 2026", "7 – 13 Dec 2026". */
export function periodLabel(period: Period, anchor: Date): string {
  const { first, last } = periodRange(period, anchor);
  if (period === 'year') return String(first.getFullYear());
  if (period === 'month') return `${MONTHS_LONG[first.getMonth()]} ${first.getFullYear()}`;
  const from = first.getMonth() === last.getMonth() ? `${first.getDate()}` : `${first.getDate()} ${MONTHS[first.getMonth()]}`;
  return `${from} – ${last.getDate()} ${MONTHS[last.getMonth()]} ${last.getFullYear()}`;
}

/** 0 for no drawing, then 1 to 5 as the minutes of the day grow. */
export function levelFor(seconds: number): 0 | 1 | 2 | 3 | 4 | 5 {
  if (seconds <= 0) return 0;
  if (seconds < 10 * 60) return 1;
  if (seconds < 20 * 60) return 2;
  if (seconds < 40 * 60) return 3;
  if (seconds < 60 * 60) return 4;
  return 5;
}

/** Weeks of seven days, Monday first, covering [first, last]; days outside it are null. */
function weeksOf(first: Date, last: Date): (Date | null)[][] {
  const weeks: (Date | null)[][] = [];
  let start = addDays(first, -weekday(first));
  while (start <= last) {
    const from = start;
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((d) => (d >= first && d <= last ? d : null)));
    start = addDays(start, 7);
  }
  return weeks;
}

/** The weeks (columns) of a year, each seven days Monday first; days outside the year are null. */
export function yearWeeks(year: number): (Date | null)[][] {
  const { first, last } = periodRange('year', new Date(year, 0, 1));
  return weeksOf(first, last);
}

/** Where each month's name goes over the year's weeks: the first week that holds its 1st. */
export function monthLabels(weeks: (Date | null)[][]): { column: number; label: string }[] {
  const out: { column: number; label: string }[] = [];
  weeks.forEach((week, column) => {
    const starts = week.find((d) => d?.getDate() === 1);
    if (starts) out.push({ column, label: MONTHS[starts.getMonth()]! });
  });
  return out;
}

/** The weeks (rows) of a month's calendar, Monday first; days outside the month are null. */
export function monthWeeks(year: number, month: number): (Date | null)[][] {
  const { first, last } = periodRange('month', new Date(year, month, 1));
  return weeksOf(first, last);
}

/** The seven days of the week that holds `anchor`. */
export function weekDays(anchor: Date): Date[] {
  const { first } = periodRange('week', anchor);
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

const sessionsText = (n: number) => (n === 1 ? '1 session' : `${n} sessions`);

/** "Tue 9 Dec · 3 sessions · 42 min". */
export function dayTitle(day: Date, sessions: number, seconds: number): string {
  const name = `${WEEKDAYS[weekday(day)]} ${day.getDate()} ${MONTHS[day.getMonth()]}`;
  return sessions ? `${name} · ${sessionsText(sessions)} · ${formatTotal(seconds)}` : `${name} · no sessions`;
}

/** "Today 07:40", "Yesterday 21:05", "Sat 13 Dec 21:05": the session's own local time, whatever the browser's zone is now. */
export function sessionTime(startedAt: string, utcOffset: number, today: Date): string {
  const local = new Date(Date.parse(startedAt) + utcOffset * 60_000);
  const day = new Date(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const time = `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
  const diff = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - day.getTime()) / 86_400_000);
  if (diff === 0) return `Today ${time}`;
  if (diff === 1) return `Yesterday ${time}`;
  const name = `${WEEKDAYS[weekday(day)]} ${day.getDate()} ${MONTHS[day.getMonth()]}`;
  return `${name}${day.getFullYear() === today.getFullYear() ? '' : ` ${day.getFullYear()}`} ${time}`;
}

/** "Today", "12 Oct", "12 Oct 2025": the session's own local day. */
export function sessionDate(startedAt: string, utcOffset: number, today: Date): string {
  const local = new Date(Date.parse(startedAt) + utcOffset * 60_000);
  const day = new Date(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  if (toDay(day) === toDay(today)) return 'Today';
  return `${day.getDate()} ${MONTHS[day.getMonth()]}${day.getFullYear() === today.getFullYear() ? '' : ` ${day.getFullYear()}`}`;
}

export const daysText = (n: number) => (n === 1 ? '1 day' : `${n} days`);
