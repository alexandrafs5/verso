import { describe, expect, it } from 'vitest';
import {
  fillDays,
  isDaily,
  localToday,
  parsePeriod,
  periodHref,
  periodRange,
  yearOptions,
} from './stats-period';

const today = '2026-12-10';
const parse = (query: string) => parsePeriod(new URLSearchParams(query), today);

describe('parsePeriod', () => {
  it('opens on the current year', () => {
    expect(parse('')).toEqual({ kind: 'year', year: 2026 });
    expect(parse('period=week&year=2020')).toEqual({ kind: 'year', year: 2020 });
  });

  it('falls back for invalid values', () => {
    expect(parse('year=2090')).toEqual({ kind: 'year', year: 2026 });
    expect(parse('period=month&month=2026-13')).toEqual({ kind: 'month', month: '2026-12' });
    expect(parse('period=custom&from=2026-02-30&to=2027-01-01')).toEqual({
      kind: 'custom',
      from: '2026-01-01',
      to: today,
    });
  });

  it('keeps an empty custom date, which cannot be asked', () => {
    const period = parse('period=custom&from=&to=2026-03-01');
    expect(period).toEqual({ kind: 'custom', from: '', to: '2026-03-01' });
    expect(periodRange(period)).toBeNull();
    expect(periodRange(parse('period=custom&from=2026-03-02&to=2026-03-01'))).toBeNull();
  });

  it('round trips through the href', () => {
    for (const query of [
      '',
      'period=year&year=2024',
      'period=month&month=2024-02',
      'period=custom&from=2026-01-10&to=2026-02-20',
      'period=all',
    ]) {
      expect(periodHref(parse(query), today)).toBe(query ? `/stats?${query}` : '/stats');
    }
  });
});

describe('periodRange and isDaily', () => {
  it('covers a whole month and year', () => {
    expect(periodRange(parse('period=month&month=2024-02'))).toEqual({
      from: '2024-02-01',
      to: '2024-02-29',
    });
    expect(periodRange(parse('year=2025'))).toEqual({ from: '2025-01-01', to: '2025-12-31' });
    expect(periodRange(parse('period=all'))).toEqual({});
  });

  it('draws days for a month and up to 62 days', () => {
    expect(isDaily(parse('period=month'))).toBe(true);
    expect(isDaily(parse('period=custom&from=2026-01-01&to=2026-03-03'))).toBe(true);
    expect(isDaily(parse('period=custom&from=2026-01-01&to=2026-03-04'))).toBe(false);
    expect(isDaily(parse('year=2025'))).toBe(false);
  });

  it('fills the days without a session', () => {
    expect(fillDays('2025-12-31', '2026-01-02', [{ date: '2026-01-01', pages: 5 }])).toEqual([
      { date: '2025-12-31', pages: 0 },
      { date: '2026-01-01', pages: 5 },
      { date: '2026-01-02', pages: 0 },
    ]);
  });
});

describe('yearOptions and localToday', () => {
  it('lists every year from the first with data', () => {
    const data = { months: [{ month: '2025-03' }], booksPerYear: [{ year: 2023 }] };
    expect(yearOptions(data, today)).toEqual([2026, 2025, 2024, 2023]);
    expect(yearOptions({ months: [], booksPerYear: [] }, today)).toEqual([2026]);
    expect(yearOptions({ months: [], booksPerYear: [] }, today, 2025)).toEqual([2026, 2025]);
  });

  it('reads the date in the time zone', () => {
    const now = new Date('2026-01-01T02:00:00Z');
    expect(localToday('America/Bogota', now)).toBe('2025-12-31');
    expect(localToday('UTC', now)).toBe('2026-01-01');
  });
});
