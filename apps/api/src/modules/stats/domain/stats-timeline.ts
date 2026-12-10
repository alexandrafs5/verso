import { addDays } from '../../reading/domain/local-date.js';
import type { LocalDate } from '../../reading/domain/reading-lifecycle.js';
import { StreakCalculator } from '../../reading/domain/streak-calculator.js';

/** Longer ranges only chart the months that have sessions (SPEC 36). */
const MAX_RANGE_MONTHS = 120;

export type Range = { from: LocalDate; to: LocalDate } | null;
export type DayPages = { date: LocalDate; pages: number };

export type MonthStats = {
  month: string;
  pages: number;
  daysRead: number;
  avgPagesPerDay: number | null;
};

/** Pages per day read, or null without a day. */
export function pagesPerDay(pages: number, daysRead: number): number | null {
  return daysRead === 0 ? null : Math.round(pages / daysRead);
}

/** One entry per day with a session, oldest first. Days with only 0 pages stay. */
export function byDay(sessions: readonly DayPages[]): DayPages[] {
  const days = new Map<LocalDate, number>();
  for (const { date, pages } of sessions) days.set(date, (days.get(date) ?? 0) + pages);
  return [...days]
    .map(([date, pages]) => ({ date, pages }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function longestStreak(dates: readonly LocalDate[]): number {
  const last = [...dates].sort().at(-1);
  return last === undefined ? 0 : StreakCalculator.calculate(dates, last).longest;
}

/** The calendar year the range covers exactly, or null. */
export function goalYear(range: Range): number | null {
  if (!range) return null;
  const year = range.from.slice(0, 4);
  return range.from === `${year}-01-01` && range.to === `${year}-12-31` ? Number(year) : null;
}

const monthIndex = (date: LocalDate): number =>
  Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;

const monthName = (index: number): string =>
  `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`;

/** One entry per month with zeros, oldest first. `days` is `byDay` output for the range. */
export function monthsOf(days: readonly DayPages[], range: Range): MonthStats[] {
  const first = days[0];
  const last = days.at(-1);
  if (!first || !last) return [];
  const useRange = range && monthIndex(range.to) - monthIndex(range.from) < MAX_RANGE_MONTHS;
  const start = monthIndex(useRange ? range.from : first.date);
  const end = monthIndex(useRange ? range.to : last.date);

  const totals = new Map<number, { pages: number; daysRead: number }>();
  for (const day of days) {
    const total = totals.get(monthIndex(day.date)) ?? { pages: 0, daysRead: 0 };
    totals.set(monthIndex(day.date), {
      pages: total.pages + day.pages,
      daysRead: total.daysRead + 1,
    });
  }
  return Array.from({ length: end - start + 1 }, (_, offset) => {
    const { pages, daysRead } = totals.get(start + offset) ?? { pages: 0, daysRead: 0 };
    return {
      month: monthName(start + offset),
      pages,
      daysRead,
      avgPagesPerDay: pagesPerDay(pages, daysRead),
    };
  });
}

/** Books finished per year with zeros. Readings without a finish date are not charted. */
export function yearsOf(
  finishedOn: readonly (LocalDate | null)[],
): { year: number; books: number }[] {
  const years = finishedOn.flatMap((date) => (date ? [Number(date.slice(0, 4))] : []));
  if (years.length === 0) return [];
  const first = Math.min(...years);
  return Array.from({ length: Math.max(...years) - first + 1 }, (_, offset) => ({
    year: first + offset,
    books: years.filter((year) => year === first + offset).length,
  }));
}

/** Days from `from` to `to`, both counted. 0 or less when `to` is before `from`. */
export function daysBetween(from: LocalDate, to: LocalDate): number {
  if (to < from) return 0;
  let days = 1;
  for (let date = from; date < to; date = addDays(date, 1)) days += 1;
  return days;
}
