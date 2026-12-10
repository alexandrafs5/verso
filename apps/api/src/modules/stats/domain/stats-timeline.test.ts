import { describe, expect, it } from 'vitest';
import {
  byDay,
  daysBetween,
  goalYear,
  longestStreak,
  monthsOf,
  pagesPerDay,
  yearsOf,
} from './stats-timeline.js';

describe('stats timeline', () => {
  it('adds the sessions of a day and keeps days with 0 pages', () => {
    expect(
      byDay([
        { date: '2026-12-02', pages: 5 },
        { date: '2026-12-01', pages: 0 },
        { date: '2026-12-02', pages: 7 },
      ]),
    ).toEqual([
      { date: '2026-12-01', pages: 0 },
      { date: '2026-12-02', pages: 12 },
    ]);
  });

  it('divides by the days read, rounded, or null without one', () => {
    expect(pagesPerDay(10, 4)).toBe(3);
    expect(pagesPerDay(0, 0)).toBeNull();
  });

  it('finds the longest run of consecutive dates', () => {
    expect(longestStreak([])).toBe(0);
    expect(longestStreak(['2026-12-31', '2027-01-01', '2027-01-03'])).toBe(2);
  });

  it('knows a goal year only from 1 January to 31 December', () => {
    expect(goalYear({ from: '2026-01-01', to: '2026-12-31' })).toBe(2026);
    expect(goalYear({ from: '2026-01-01', to: '2027-12-31' })).toBeNull();
    expect(goalYear({ from: '2026-01-01', to: '2026-12-30' })).toBeNull();
    expect(goalYear(null)).toBeNull();
  });

  it('fills every month of the range with zeros', () => {
    const months = monthsOf([{ date: '2026-02-10', pages: 30 }], {
      from: '2026-01-15',
      to: '2026-03-01',
    });
    expect(months).toEqual([
      { month: '2026-01', pages: 0, daysRead: 0, avgPagesPerDay: null },
      { month: '2026-02', pages: 30, daysRead: 1, avgPagesPerDay: 30 },
      { month: '2026-03', pages: 0, daysRead: 0, avgPagesPerDay: null },
    ]);
  });

  it('charts first to last session for all time and very long ranges', () => {
    const days = [
      { date: '2025-12-31', pages: 1 },
      { date: '2026-01-01', pages: 2 },
    ];
    expect(monthsOf(days, null).map((m) => m.month)).toEqual(['2025-12', '2026-01']);
    expect(monthsOf(days, { from: '1900-01-01', to: '2100-12-31' })).toHaveLength(2);
    expect(monthsOf(days, { from: '2017-01-01', to: '2026-12-31' })).toHaveLength(120);
  });

  it('has no months without sessions', () => {
    expect(monthsOf([], { from: '2026-01-01', to: '2026-12-31' })).toEqual([]);
  });

  it('counts books per year with zeros and skips unknown dates', () => {
    expect(yearsOf(['2024-05-01', null, '2026-01-01', '2026-02-01'])).toEqual([
      { year: 2024, books: 1 },
      { year: 2025, books: 0 },
      { year: 2026, books: 2 },
    ]);
    expect(yearsOf([null])).toEqual([]);
  });

  it('counts both ends of a read', () => {
    expect(daysBetween('2026-02-28', '2026-03-01')).toBe(2);
    expect(daysBetween('2026-03-01', '2026-03-01')).toBe(1);
    expect(daysBetween('2026-03-02', '2026-03-01')).toBe(0);
  });
});
