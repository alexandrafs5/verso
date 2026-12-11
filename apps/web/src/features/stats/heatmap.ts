import type { DayPages, StatsPeriod } from './stats-period';

export type CalendarRange = { from: string; to: string };
/** `pages` is null on a day without a session; 0 is a session without a page count. */
export type CalendarDay = { date: string; pages: number | null };
/** Seven slots, top row first; null is a day outside the range. */
export type CalendarWeek = (CalendarDay | null)[];
export type ShadeLevel = 0 | 1 | 2 | 3 | 4;

const DAY_MS = 86_400_000;
const ALL_TIME_DAYS = 365;

const time = (date: string) => Date.parse(`${date}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function addDays(date: string, days: number): string {
  return iso(time(date) + days * DAY_MS);
}

/** The days the calendar shows for a period. Null: that period has daily bars instead. */
export function calendarRange(period: StatsPeriod, today: string): CalendarRange | null {
  if (period.kind === 'all') return { from: addDays(today, 1 - ALL_TIME_DAYS), to: today };
  if (period.kind !== 'year') return null;
  const end = `${period.year}-12-31`;
  return { from: `${period.year}-01-01`, to: end < today ? end : today };
}

/**
 * Whether the months say the range holds a session. 'maybe' is a session in a first month the range
 * only holds the end of: the days have to say.
 */
export function readingIn(
  months: { month: string; daysRead: number }[],
  { from }: CalendarRange,
): 'none' | 'maybe' | 'sure' {
  const first = from.slice(0, 7);
  const read = months.filter(({ month, daysRead }) => daysRead > 0 && month >= first);
  if (read.length === 0) return 'none';
  return from.endsWith('-01') || read.some(({ month }) => month > first) ? 'sure' : 'maybe';
}

/** 0 is Sunday. Spanish weeks start on Monday. */
export function weekStartOf(locale: string): 0 | 1 {
  return locale.startsWith('es') ? 1 : 0;
}

export function calendarWeeks(
  { from, to }: CalendarRange,
  days: DayPages[],
  weekStart: 0 | 1,
): CalendarWeek[] {
  const pages = new Map(days.map((day) => [day.date, day.pages]));
  const lead = (new Date(time(from)).getUTCDay() - weekStart + 7) % 7;
  const slots: CalendarWeek = Array.from({ length: lead }, () => null);
  for (let date = from; date <= to; date = addDays(date, 1)) {
    slots.push({ date, pages: pages.get(date) ?? null });
  }
  while (slots.length % 7 !== 0) slots.push(null);
  return Array.from({ length: slots.length / 7 }, (_, i) => slots.slice(i * 7, i * 7 + 7));
}

/** The weeks that hold the first day of a month, which carry its label. */
export function monthStarts(weeks: CalendarWeek[]): { week: number; date: string }[] {
  return weeks.flatMap((days, week) => {
    const first = days.find((day) => day?.date.endsWith('-01'));
    return first ? [{ week, date: first.date }] : [];
  });
}

export function shadeLevel(pages: number | null): ShadeLevel {
  if (pages === null) return 0;
  if (pages < 20) return 1;
  if (pages < 40) return 2;
  return pages < 70 ? 3 : 4;
}
