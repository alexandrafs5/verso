import { describe, expect, it } from 'vitest';
import { readingSummary } from './reading-summary.js';

const finished = (day: string | null) => ({
  state: 'FINISHED' as const,
  finishedOn: day ? new Date(`${day}T00:00:00Z`) : null,
});

describe('readingSummary', () => {
  it('is empty without finished readings', () => {
    const open = { state: 'IN_PROGRESS' as const, finishedOn: null };
    const dropped = { state: 'ABANDONED' as const, finishedOn: null };
    expect(readingSummary([open, dropped])).toEqual({ readCount: 0, finishedOn: null });
  });

  it('counts every finished reading and takes the latest date', () => {
    const readings = [finished('2026-01-01'), finished(null), finished('2020-05-05')];
    expect(readingSummary(readings)).toEqual({ readCount: 3, finishedOn: '2026-01-01' });
  });

  it('has no date when no finished reading has one', () => {
    expect(readingSummary([finished(null)])).toEqual({ readCount: 1, finishedOn: null });
  });
});
