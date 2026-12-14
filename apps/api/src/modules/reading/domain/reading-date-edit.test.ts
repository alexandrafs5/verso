import { describe, expect, it } from 'vitest';
import { ReadingDateEdit, ReadingDateError } from './reading-date-edit.js';
import { localToday } from './local-date.js';

const today = '2026-12-09';
const open = { state: 'IN_PROGRESS', startedOn: null, finishedOn: null } as const;
const finished = { state: 'FINISHED', startedOn: '2025-01-02', finishedOn: '2025-02-10' } as const;

const codeOf = (run: () => unknown): string | null => {
  try {
    run();
    return null;
  } catch (error) {
    return error instanceof ReadingDateError ? error.code : 'OTHER';
  }
};

describe('ReadingDateEdit', () => {
  it('stores a new start date and keeps the finish date', () => {
    expect(
      ReadingDateEdit.apply({ reading: finished, patch: { startedOn: '2025-01-05' }, today }),
    ).toEqual({
      startedOn: '2025-01-05',
      finishedOn: '2025-02-10',
    });
  });

  it('clears a date with null', () => {
    expect(
      ReadingDateEdit.apply({ reading: finished, patch: { finishedOn: null }, today }),
    ).toEqual({
      startedOn: '2025-01-02',
      finishedOn: null,
    });
  });

  it('accepts today and rejects tomorrow', () => {
    expect(
      codeOf(() => ReadingDateEdit.apply({ reading: open, patch: { startedOn: today }, today })),
    ).toBeNull();
    expect(
      codeOf(() =>
        ReadingDateEdit.apply({ reading: finished, patch: { finishedOn: '2026-12-10' }, today }),
      ),
    ).toBe('READING_DATE_IN_FUTURE');
  });

  it('rejects a finish date on an open or abandoned reading', () => {
    for (const state of ['IN_PROGRESS', 'ABANDONED'] as const) {
      const reading = { state, startedOn: null, finishedOn: null };
      expect(
        codeOf(() =>
          ReadingDateEdit.apply({ reading, patch: { finishedOn: '2025-01-01' }, today }),
        ),
      ).toBe('FINISHED_DATE_NOT_ALLOWED');
      expect(
        codeOf(() => ReadingDateEdit.apply({ reading, patch: { finishedOn: null }, today })),
      ).toBeNull();
    }
  });

  it('edits the start date of an open reading', () => {
    const reading = { state: 'IN_PROGRESS', startedOn: null, finishedOn: null } as const;
    expect(
      ReadingDateEdit.apply({ reading, patch: { startedOn: '2026-03-03' }, today }).startedOn,
    ).toBe('2026-03-03');
  });

  it('rejects a finish before the start, also against the stored date', () => {
    expect(
      codeOf(() =>
        ReadingDateEdit.apply({ reading: finished, patch: { finishedOn: '2025-01-01' }, today }),
      ),
    ).toBe('READING_DATES_ORDER');
    expect(
      codeOf(() =>
        ReadingDateEdit.apply({ reading: finished, patch: { startedOn: '2025-03-01' }, today }),
      ),
    ).toBe('READING_DATES_ORDER');
  });

  it('allows the same day for start and finish', () => {
    expect(
      codeOf(() =>
        ReadingDateEdit.apply({ reading: finished, patch: { finishedOn: '2025-01-02' }, today }),
      ),
    ).toBeNull();
  });

  it('lets an unknown date pass the order check', () => {
    const reading = { state: 'FINISHED', startedOn: null, finishedOn: '2025-02-10' } as const;
    expect(
      codeOf(() => ReadingDateEdit.apply({ reading, patch: { startedOn: null }, today })),
    ).toBeNull();
  });

  it('judges "today" by the time zone of the caller', () => {
    const now = new Date('2026-12-10T03:00:00Z');
    const tokyo = localToday('Asia/Tokyo', now);
    const hermosillo = localToday('America/Hermosillo', now);
    expect(
      codeOf(() =>
        ReadingDateEdit.apply({
          reading: open,
          patch: { startedOn: '2026-12-10' },
          today: tokyo,
        }),
      ),
    ).toBeNull();
    expect(
      codeOf(() =>
        ReadingDateEdit.apply({
          reading: finished,
          patch: { startedOn: '2026-12-10' },
          today: hermosillo,
        }),
      ),
    ).toBe('READING_DATE_IN_FUTURE');
  });
});
