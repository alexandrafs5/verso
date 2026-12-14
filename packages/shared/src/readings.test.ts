import { describe, expect, it } from 'vitest';
import { readingsResponseSchema, updateReadingBodySchema } from './readings.js';

describe('updateReadingBodySchema', () => {
  it('accepts a start date, a finish date and null to clear', () => {
    expect(updateReadingBodySchema.safeParse({ startedOn: '2026-03-03' }).success).toBe(true);
    expect(updateReadingBodySchema.safeParse({ finishedOn: null }).success).toBe(true);
    expect(
      updateReadingBodySchema.safeParse({ startedOn: null, finishedOn: '2026-04-01' }).success,
    ).toBe(true);
  });

  it('needs at least one key', () => {
    expect(updateReadingBodySchema.safeParse({}).success).toBe(false);
  });

  it('rejects bad dates', () => {
    expect(updateReadingBodySchema.safeParse({ startedOn: '03/03/2026' }).success).toBe(false);
    expect(updateReadingBodySchema.safeParse({ startedOn: '0000-01-01' }).success).toBe(false);
    expect(updateReadingBodySchema.safeParse({ startedOn: 5 }).success).toBe(false);
  });
});

describe('readingsResponseSchema', () => {
  it('parses a reading', () => {
    const parsed = readingsResponseSchema.safeParse({
      items: [
        {
          id: '0190f0f0-1234-7abc-8def-0123456789ab',
          number: 1,
          state: 'FINISHED',
          startedOn: null,
          finishedOn: '2025-02-10',
          currentPage: null,
          percentBp: 10000,
        },
      ],
    });
    expect(parsed.success).toBe(true);
  });
});
