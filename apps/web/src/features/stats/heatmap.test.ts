import { describe, expect, it } from 'vitest';
import {
  calendarRange,
  calendarWeeks,
  monthStarts,
  shadeLevel,
  weekStartOf,
  readingIn,
} from './heatmap';

const today = '2026-12-10';
const dates = (weeks: ReturnType<typeof calendarWeeks>) =>
  weeks.flat().flatMap((day) => (day ? [day.date] : []));

describe('calendarRange', () => {
  it('shows a past year whole and the current year up to today', () => {
    expect(calendarRange({ kind: 'year', year: 2025 }, today)).toEqual({
      from: '2025-01-01',
      to: '2025-12-31',
    });
    expect(calendarRange({ kind: 'year', year: 2026 }, today)).toEqual({
      from: '2026-01-01',
      to: today,
    });
  });

  it('shows the last 365 days for all time', () => {
    expect(calendarRange({ kind: 'all' }, today)).toEqual({ from: '2025-12-11', to: today });
  });

  it('has no calendar for a month or a custom range', () => {
    expect(calendarRange({ kind: 'month', month: '2026-03' }, today)).toBeNull();
    expect(calendarRange({ kind: 'custom', from: '2026-01-01', to: today }, today)).toBeNull();
  });
});

describe('calendarWeeks', () => {
  const march = { from: '2026-03-01', to: '2026-03-10' };

  it('puts Sunday or Monday in the top row', () => {
    // 1 March 2026 is a Sunday.
    expect(calendarWeeks(march, [], 0)[0]?.[0]?.date).toBe('2026-03-01');
    const monday = calendarWeeks(march, [], 1);
    expect(monday[0]?.[6]?.date).toBe('2026-03-01');
    expect(monday[1]?.[0]?.date).toBe('2026-03-02');
    expect(weekStartOf('en')).toBe(0);
    expect(weekStartOf('es-ES')).toBe(1);
  });

  it('keeps every week seven slots, blank outside the range', () => {
    const weeks = calendarWeeks(march, [], 0);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(weeks.at(-1)?.slice(3)).toEqual([null, null, null, null]);
  });

  it('keeps the pages of read days and null for the others', () => {
    const [week] = calendarWeeks(march, [{ date: '2026-03-02', pages: 0 }], 0);
    expect(week?.[1]?.pages).toBe(0);
    expect(week?.[0]?.pages).toBeNull();
  });

  it('has every day of a leap year', () => {
    const weeks = calendarWeeks({ from: '2028-01-01', to: '2028-12-31' }, [], 0);
    expect(dates(weeks)).toHaveLength(366);
    expect(dates(weeks)).toContain('2028-02-29');
  });

  it('labels the week where each month starts', () => {
    const weeks = calendarWeeks({ from: '2026-01-01', to: '2026-03-10' }, [], 0);
    expect(monthStarts(weeks)).toEqual([
      { week: 0, date: '2026-01-01' },
      { week: 5, date: '2026-02-01' },
      { week: 9, date: '2026-03-01' },
    ]);
  });
});

describe('shadeLevel', () => {
  it.each([
    [null, 0],
    [0, 1],
    [19, 1],
    [20, 2],
    [39, 2],
    [40, 3],
    [69, 3],
    [70, 4],
  ])('gives %s pages level %s', (pages, level) => {
    expect(shadeLevel(pages)).toBe(level);
  });
});

describe('readingIn', () => {
  const range = { from: '2025-12-11', to: '2026-12-10' };
  const month = (month: string, daysRead = 1) => ({ month, daysRead });

  it.each([
    ['no months', [], 'none'],
    ['reading only before the range', [month('2025-11')], 'none'],
    ['months without a day read', [month('2026-03', 0)], 'none'],
    ['reading only in the cut first month', [month('2025-12')], 'maybe'],
    ['reading after the first month', [month('2025-12'), month('2026-01')], 'sure'],
  ])('%s', (_, months, expected) => {
    expect(readingIn(months, range)).toBe(expected);
  });

  it('is sure about a first month the range holds whole', () => {
    expect(readingIn([month('2026-01')], { from: '2026-01-01', to: '2026-12-31' })).toBe('sure');
  });
});
