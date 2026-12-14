import { describe, expect, it } from 'vitest';
import { localToday } from './local-date.js';
import { StreakCalculator } from './streak-calculator.js';

const TODAY = '2026-06-15';

describe('StreakCalculator current streak', () => {
  it('is 0 with no sessions and last7 is all false', () => {
    const result = StreakCalculator.calculate([], TODAY);
    expect(result.current).toBe(0);
    expect(result.longest).toBe(0);
    expect(result.last7).toHaveLength(7);
    expect(result.last7.every((day) => !day.read)).toBe(true);
  });

  it('counts today and yesterday', () => {
    expect(StreakCalculator.calculate(['2026-06-14', '2026-06-15'], TODAY).current).toBe(2);
  });

  it('does not break when today has no session yet', () => {
    expect(StreakCalculator.calculate(['2026-06-13', '2026-06-14'], TODAY).current).toBe(2);
  });

  it('is 0 when neither today nor yesterday has a session', () => {
    expect(StreakCalculator.calculate(['2026-06-13'], TODAY).current).toBe(0);
  });

  it('breaks on a gap with no grace days', () => {
    expect(
      StreakCalculator.calculate(['2026-06-12', '2026-06-14', '2026-06-15'], TODAY).current,
    ).toBe(2);
  });

  it('counts a session only today as 1', () => {
    expect(StreakCalculator.calculate([TODAY], TODAY).current).toBe(1);
  });

  it('counts duplicate dates once', () => {
    const result = StreakCalculator.calculate([TODAY, TODAY, '2026-06-14', '2026-06-14'], TODAY);
    expect(result.current).toBe(2);
    expect(result.longest).toBe(2);
  });

  it('ignores dates after today and unsorted input', () => {
    const result = StreakCalculator.calculate(
      ['2026-06-17', '2026-06-15', '2026-06-16', '2026-06-14'],
      TODAY,
    );
    expect(result.current).toBe(2);
    expect(result.longest).toBe(2);
    expect(result.last7.some((day) => day.date > TODAY)).toBe(false);
  });

  it('accepts any iterable', () => {
    expect(StreakCalculator.calculate(new Set(['2026-06-14', TODAY]), TODAY).current).toBe(2);
  });
});

describe('StreakCalculator longest streak', () => {
  it('finds a past run longer than the current one', () => {
    const result = StreakCalculator.calculate(
      ['2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04', '2026-06-15'],
      TODAY,
    );
    expect(result.current).toBe(1);
    expect(result.longest).toBe(4);
  });

  it('is never less than current', () => {
    const result = StreakCalculator.calculate(['2026-06-13', '2026-06-14', '2026-06-15'], TODAY);
    expect(result.longest).toBeGreaterThanOrEqual(result.current);
    expect(result.longest).toBe(3);
  });
});

describe('StreakCalculator last7', () => {
  it('has 7 entries, oldest first, ending today', () => {
    const { last7 } = StreakCalculator.calculate(['2026-06-09', '2026-06-12', '2026-06-15'], TODAY);
    expect(last7.map((day) => day.date)).toEqual([
      '2026-06-09',
      '2026-06-10',
      '2026-06-11',
      '2026-06-12',
      '2026-06-13',
      '2026-06-14',
      '2026-06-15',
    ]);
    expect(last7.map((day) => day.read)).toEqual([true, false, false, true, false, false, true]);
  });

  it('ignores sessions older than 7 days', () => {
    const { last7 } = StreakCalculator.calculate(['2026-06-08'], TODAY);
    expect(last7.every((day) => !day.read)).toBe(true);
  });
});

describe('StreakCalculator calendar edges', () => {
  it('counts across the year end', () => {
    const result = StreakCalculator.calculate(
      ['2026-12-30', '2026-12-31', '2027-01-01'],
      '2027-01-01',
    );
    expect(result.current).toBe(3);
    expect(result.last7.at(-1)).toEqual({ date: '2027-01-01', read: true });
    expect(result.last7[4]).toEqual({ date: '2026-12-30', read: true });
  });

  it('counts across a month end', () => {
    expect(StreakCalculator.calculate(['2026-01-31', '2026-02-01'], '2026-02-01').current).toBe(2);
  });

  it('counts across a leap day', () => {
    const result = StreakCalculator.calculate(
      ['2028-02-28', '2028-02-29', '2028-03-01'],
      '2028-03-01',
    );
    expect(result.current).toBe(3);
    expect(result.longest).toBe(3);
  });

  it('treats 28 Feb and 1 Mar as consecutive in a common year only', () => {
    expect(StreakCalculator.calculate(['2026-02-28', '2026-03-01'], '2026-03-01').current).toBe(2);
    expect(StreakCalculator.calculate(['2028-02-28', '2028-03-01'], '2028-03-01').current).toBe(1);
  });
});

describe('StreakCalculator with time zones', () => {
  // 03:00 UTC on 1 March: still 28 February in Hermosillo, already 1 March in Tokyo.
  const now = new Date('2026-03-01T03:00:00Z');
  const sessions = ['2026-02-27', '2026-02-28'];

  it('gives a different today and so a different streak per zone', () => {
    const hermosillo = StreakCalculator.calculate(sessions, localToday('America/Hermosillo', now));
    const tokyo = StreakCalculator.calculate(sessions, localToday('Asia/Tokyo', now));
    expect(hermosillo.current).toBe(2);
    expect(hermosillo.last7.at(-1)).toEqual({ date: '2026-02-28', read: true });
    // Tokyo: 1 March has no session yet, so the streak still stands through yesterday.
    expect(tokyo.current).toBe(2);
    expect(tokyo.last7.at(-1)).toEqual({ date: '2026-03-01', read: false });
  });

  it('breaks a Tokyo streak one day later than a Hermosillo one would still hold', () => {
    const later = new Date('2026-03-02T03:00:00Z');
    const hermosillo = StreakCalculator.calculate(
      sessions,
      localToday('America/Hermosillo', later),
    );
    const tokyo = StreakCalculator.calculate(sessions, localToday('Asia/Tokyo', later));
    expect(hermosillo.current).toBe(2);
    expect(tokyo.current).toBe(0);
  });
});
