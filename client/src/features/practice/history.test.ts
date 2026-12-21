import { describe, expect, it } from 'vitest';
import { dayTitle, fromDay, isCurrent, levelFor, monthLabels, monthWeeks, periodLabel, periodRange, sessionDate, sessionTime, shiftPeriod, toDay, weekDays, yearWeeks } from './history';

const d = (day: string) => fromDay(day);

describe('history periods', () => {
  it('writes and reads local days', () => {
    expect(toDay(new Date(2026, 11, 9))).toBe('2026-12-09');
    expect(toDay(fromDay('2026-01-31'))).toBe('2026-01-31');
  });

  it('finds the range of a year, a month and a week (Monday first)', () => {
    const range = (p: 'year' | 'month' | 'week', day: string) => {
      const r = periodRange(p, d(day));
      return [toDay(r.first), toDay(r.last)];
    };
    expect(range('year', '2026-12-09')).toEqual(['2026-01-01', '2026-12-31']);
    expect(range('month', '2024-02-10')).toEqual(['2024-02-01', '2024-02-29']);
    // 9 Dec 2026 is a Wednesday
    expect(range('week', '2026-12-09')).toEqual(['2026-12-07', '2026-12-13']);
    // a Sunday belongs to the week that began the Monday before
    expect(range('week', '2026-12-13')).toEqual(['2026-12-07', '2026-12-13']);
    expect(range('week', '2026-12-28')).toEqual(['2026-12-28', '2027-01-03']);
  });

  it('moves to the previous and next period', () => {
    expect(toDay(shiftPeriod('year', d('2026-12-09'), -1))).toBe('2025-01-01');
    expect(toDay(shiftPeriod('month', d('2026-01-31'), -1))).toBe('2025-12-01');
    expect(toDay(shiftPeriod('month', d('2026-12-09'), 1))).toBe('2027-01-01');
    expect(toDay(shiftPeriod('week', d('2026-12-09'), 1))).toBe('2026-12-14');
    expect(toDay(shiftPeriod('week', d('2027-01-01'), -1))).toBe('2026-12-21');
  });

  it('knows the current period', () => {
    expect(isCurrent('week', d('2026-12-07'), d('2026-12-13'))).toBe(true);
    expect(isCurrent('week', d('2026-12-07'), d('2026-12-14'))).toBe(false);
    expect(isCurrent('month', d('2026-12-01'), d('2026-12-31'))).toBe(true);
    expect(isCurrent('year', d('2025-06-01'), d('2026-06-01'))).toBe(false);
  });

  it('labels periods', () => {
    expect(periodLabel('year', d('2026-12-09'))).toBe('2026');
    expect(periodLabel('month', d('2026-12-09'))).toBe('December 2026');
    expect(periodLabel('week', d('2026-12-09'))).toBe('7 – 13 Dec 2026');
    expect(periodLabel('week', d('2026-12-30'))).toBe('28 Dec – 3 Jan 2027');
  });
});

describe('heatmap buckets', () => {
  it('steps the colour by drawing time', () => {
    expect(levelFor(0)).toBe(0);
    expect(levelFor(1)).toBe(1);
    expect(levelFor(9 * 60 + 59)).toBe(1);
    expect(levelFor(10 * 60)).toBe(2);
    expect(levelFor(25 * 60)).toBe(3);
    expect(levelFor(40 * 60)).toBe(4);
    expect(levelFor(60 * 60)).toBe(5);
    expect(levelFor(9 * 3600)).toBe(5);
  });

  it('lays a year out in weeks of seven, with every day once', () => {
    for (const year of [2025, 2026, 2024]) {
      const weeks = yearWeeks(year);
      expect(weeks.every((w) => w.length === 7)).toBe(true);
      const days = weeks.flat().filter((x) => x !== null);
      expect(days.length).toBe(year === 2024 ? 366 : 365);
      expect(toDay(days[0]!)).toBe(`${year}-01-01`);
      expect(toDay(days.at(-1)!)).toBe(`${year}-12-31`);
    }
    // 1 Jan 2026 is a Thursday: Monday to Wednesday of the first column are empty
    const first = yearWeeks(2026)[0]!;
    expect(first.slice(0, 3)).toEqual([null, null, null]);
    expect(toDay(first[3]!)).toBe('2026-01-01');
    expect(yearWeeks(2026)).toHaveLength(53);
  });

  it('puts month names over the week that holds the 1st', () => {
    const labels = monthLabels(yearWeeks(2026));
    expect(labels.map((l) => l.label)).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
    expect(labels[0]!.column).toBe(0);
    // 1 Feb 2026 is a Sunday, in the 5th week
    expect(labels[1]!.column).toBe(4);
  });

  it('lays a month out as a calendar', () => {
    const weeks = monthWeeks(2026, 1); // February 2026 starts on a Sunday
    expect(weeks).toHaveLength(5);
    expect(weeks[0]!.slice(0, 6).every((x) => x === null)).toBe(true);
    expect(toDay(weeks[0]![6]!)).toBe('2026-02-01');
    expect(weeks.flat().filter(Boolean)).toHaveLength(28);
  });

  it('lists the days of a week', () => {
    expect(weekDays(d('2026-12-09')).map(toDay)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
  });

  it('titles a day', () => {
    expect(dayTitle(d('2026-12-08'), 3, 42 * 60)).toBe('Tue 8 Dec · 3 sessions · 42 min');
    expect(dayTitle(d('2026-12-09'), 1, 30)).toBe('Wed 9 Dec · 1 session · 30 sec');
    expect(dayTitle(d('2026-12-10'), 0, 0)).toBe('Thu 10 Dec · no sessions');
  });
});

describe('session times', () => {
  const today = new Date(2026, 11, 15, 12, 0);
  it('shows the time on the session’s own clock', () => {
    // 07:40 in UTC+2 is 05:40Z
    expect(sessionTime('2026-12-15T05:40:00Z', 120, today)).toBe('Today 07:40');
    expect(sessionTime('2026-12-14T19:05:00Z', -120, today)).toBe('Yesterday 17:05');
    expect(sessionTime('2026-12-13T21:05:00Z', 0, today)).toBe('Sun 13 Dec 21:05');
    expect(sessionTime('2025-12-13T21:05:00Z', 0, today)).toBe('Sat 13 Dec 2025 21:05');
    expect(sessionDate('2026-12-15T05:40:00Z', 120, today)).toBe('Today');
    expect(sessionDate('2026-10-12T23:30:00Z', 60, today)).toBe('13 Oct');
    expect(sessionDate('2025-12-13T21:05:00Z', 0, today)).toBe('13 Dec 2025');
  });
});
