import { describe, expect, it } from 'vitest';
import { daysLeftInYear, goalHint, parseGoalDraft } from './goal-hint';

describe('parseGoalDraft', () => {
  it('accepts whole numbers from 1 to 999', () => {
    expect(parseGoalDraft('1')).toBe(1);
    expect(parseGoalDraft(' 30 ')).toBe(30);
    expect(parseGoalDraft('999')).toBe(999);
  });

  it('rejects empty, zero, too large, fractional and text', () => {
    for (const bad of ['', '  ', '0', '1000', '2.5', '-3', 'abc']) {
      expect(parseGoalDraft(bad)).toBeNull();
    }
  });
});

describe('goalHint', () => {
  it('asks for a number when there is none', () => {
    expect(goalHint(null, 3, 100)).toEqual({ kind: 'empty' });
  });

  it('says the goal is already read at or below the finished count', () => {
    expect(goalHint(3, 3, 100)).toEqual({ kind: 'reached', count: 3 });
    expect(goalHint(2, 5, 100)).toEqual({ kind: 'reached', count: 5 });
  });

  it('gives one book every so many days', () => {
    expect(goalHint(10, 0, 100)).toEqual({ kind: 'pace', count: 10, days: 10 });
    expect(goalHint(30, 10, 40)).toEqual({ kind: 'pace', count: 20, days: 2 });
  });

  it('never says less than one day, also on the last day or with a large target', () => {
    expect(goalHint(999, 0, 0)).toEqual({ kind: 'pace', count: 999, days: 1 });
    expect(goalHint(999, 0, 30)).toEqual({ kind: 'pace', count: 999, days: 1 });
  });

  it('with one book left the whole remaining time is the pace', () => {
    expect(goalHint(5, 4, 30)).toEqual({ kind: 'pace', count: 1, days: 30 });
  });
});

describe('daysLeftInYear', () => {
  it('counts the days after today', () => {
    expect(daysLeftInYear('2026-01-01')).toBe(364);
    expect(daysLeftInYear('2028-01-01')).toBe(365);
    expect(daysLeftInYear('2026-12-30')).toBe(1);
    expect(daysLeftInYear('2026-12-31')).toBe(0);
  });
});
