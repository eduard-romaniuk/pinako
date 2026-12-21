import { useRef, useState } from 'react';
import { cx } from '@/components/ui';
import { dayTitle, levelFor, monthLabels, monthWeeks, toDay, WEEKDAYS, weekDays, yearWeeks, type Period } from './history';
import { formatTotal } from './duration';
import s from './History.module.css';

export interface DayTotal {
  sessions: number;
  seconds: number;
}

interface Tip {
  text: string;
  left: number;
  top: number;
}

/** Drawing time per day for a year, a month or a week; the colour grows with the time. */
export function Heatmap({ period, anchor, days, today }: { period: Period; anchor: Date; days: Map<string, DayTotal>; today: Date }) {
  const root = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const todayKey = toDay(today);

  const show = (el: HTMLElement, day: Date) => {
    const box = root.current?.getBoundingClientRect();
    if (!box) return;
    const r = el.getBoundingClientRect();
    const total = days.get(toDay(day));
    setTip({ text: dayTitle(day, total?.sessions ?? 0, total?.seconds ?? 0), left: Math.min(Math.max(r.left - box.left + r.width / 2, 90), box.width - 90), top: r.top - box.top });
  };
  const hover = (day: Date) => ({
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => show(e.currentTarget, day),
    onMouseLeave: () => setTip(null),
    'aria-label': dayTitle(day, days.get(toDay(day))?.sessions ?? 0, days.get(toDay(day))?.seconds ?? 0),
  });
  const level = (day: Date) => levelFor(days.get(toDay(day))?.seconds ?? 0);

  let body;
  if (period === 'year') {
    const weeks = yearWeeks(anchor.getFullYear());
    body = (
      <div className={s.year}>
        <div className={s.months} style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
          {monthLabels(weeks).map((m) => (
            <span key={m.column} style={{ gridColumn: m.column + 1 }}>
              {m.label}
            </span>
          ))}
        </div>
        <div className={s.yearGrid} style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
          {weeks.flatMap((week, c) =>
            week.map((day, r) =>
              day ? <i key={`${c}-${r}`} className={cx(s.cell, s[`lv${level(day)}`], toDay(day) === todayKey && s.today)} {...hover(day)} /> : <i key={`${c}-${r}`} className={s.blank} />,
            ),
          )}
        </div>
      </div>
    );
  } else if (period === 'month') {
    body = (
      <div className={s.month}>
        {WEEKDAYS.map((w) => (
          <span key={w} className={s.weekday}>
            {w}
          </span>
        ))}
        {monthWeeks(anchor.getFullYear(), anchor.getMonth()).flatMap((week, r) =>
          week.map((day, c) =>
            day ? (
              <div key={`${r}-${c}`} className={cx(s.day, s[`lv${level(day)}`], toDay(day) === todayKey && s.today)} {...hover(day)}>
                <span>{day.getDate()}</span>
                {days.get(toDay(day)) && <small>{formatTotal(days.get(toDay(day))!.seconds)}</small>}
              </div>
            ) : (
              <i key={`${r}-${c}`} className={s.blank} />
            ),
          ),
        )}
      </div>
    );
  } else {
    const week = weekDays(anchor);
    const max = Math.max(1, ...week.map((d) => days.get(toDay(d))?.seconds ?? 0));
    body = (
      <div className={s.week}>
        {week.map((day) => {
          const seconds = days.get(toDay(day))?.seconds ?? 0;
          return (
            <div key={toDay(day)} className={cx(s.bar, toDay(day) === todayKey && s.today)} {...hover(day)}>
              <div className={s.barTrack}>
                <div className={cx(s.barFill, s[`lv${level(day)}`])} style={{ height: seconds ? `${Math.max(4, (seconds / max) * 100)}%` : 0 }} />
              </div>
              <span className={s.barDay}>
                {WEEKDAYS[(day.getDay() + 6) % 7]} {day.getDate()}
              </span>
              <small>{seconds ? formatTotal(seconds) : ''}</small>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className={s.card} ref={root}>
      {body}
      <div className={s.legend} aria-hidden>
        Less
        {[0, 1, 2, 3, 4, 5].map((n) => (
          <i key={n} className={cx(s.swatch, s[`lv${n}`])} />
        ))}
        More
      </div>
      {tip && (
        <div className={s.tip} style={{ left: tip.left, top: tip.top }} role="tooltip">
          {tip.text}
        </div>
      )}
    </div>
  );
}
