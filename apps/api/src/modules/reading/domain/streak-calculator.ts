import { addDays } from './local-date.js';
import type { LocalDate } from './reading-lifecycle.js';

export type StreakDay = { date: LocalDate; read: boolean };
export type StreakResult = { current: number; longest: number; last7: StreakDay[] };

/**
 * Streaks from the distinct local dates with a session (SPEC 25). No grace days: a missed day
 * breaks the streak, except that today without a session does not break it yet.
 * Pure: no Nest or Prisma imports.
 */
export class StreakCalculator {
  static calculate(sessionDates: Iterable<LocalDate>, today: LocalDate): StreakResult {
    // ISO dates sort as strings; dates after today are ignored.
    const days = [...new Set(sessionDates)].filter((date) => date <= today).sort();
    const read = new Set(days);

    let longest = 0;
    let run = 0;
    let previous: LocalDate | null = null;
    for (const date of days) {
      run = previous !== null && addDays(previous, 1) === date ? run + 1 : 1;
      longest = Math.max(longest, run);
      previous = date;
    }

    let cursor = read.has(today) ? today : addDays(today, -1);
    let current = 0;
    while (read.has(cursor)) {
      current += 1;
      cursor = addDays(cursor, -1);
    }

    const last7: StreakDay[] = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const date = addDays(today, -offset);
      last7.push({ date, read: read.has(date) });
    }

    return { current, longest, last7 };
  }
}
