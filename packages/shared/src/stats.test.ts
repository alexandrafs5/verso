import { describe, expect, it } from 'vitest';
import { calendarQuerySchema, statsBooksQuerySchema, statsQuerySchema } from './stats.js';

describe('statsQuerySchema', () => {
  it('accepts no dates (all time) and a full range', () => {
    expect(statsQuerySchema.safeParse({}).success).toBe(true);
    expect(statsQuerySchema.safeParse({ from: '2026-01-01', to: '2026-12-31' }).success).toBe(true);
    expect(statsQuerySchema.safeParse({ from: '2026-01-01', to: '2026-01-01' }).success).toBe(true);
  });

  it('rejects one end only, a reversed range and a bad date', () => {
    expect(statsQuerySchema.safeParse({ from: '2026-01-01' }).success).toBe(false);
    expect(statsQuerySchema.safeParse({ to: '2026-01-01' }).success).toBe(false);
    expect(statsQuerySchema.safeParse({ from: '2026-02-01', to: '2026-01-31' }).success).toBe(
      false,
    );
    expect(statsQuerySchema.safeParse({ from: '2026-02-30', to: '2026-03-01' }).success).toBe(
      false,
    );
  });
});

describe('calendarQuerySchema', () => {
  it('reads the year from the query string', () => {
    expect(calendarQuerySchema.parse({ year: '2026' })).toEqual({ year: 2026 });
  });

  it('rejects a missing or out of range year', () => {
    for (const year of [undefined, '', 'abc', '1899', '10000', '2026.5']) {
      expect(calendarQuerySchema.safeParse({ year }).success).toBe(false);
    }
  });
});

describe('statsBooksQuerySchema', () => {
  const author = '0190f0f0-1234-7abc-8def-000000000001';

  it('takes exactly one of genre and author, with or without a period', () => {
    expect(statsBooksQuerySchema.safeParse({ genre: 'fantasy' }).success).toBe(true);
    const dated = { author, from: '2026-01-01', to: '2026-12-31' };
    expect(statsBooksQuerySchema.safeParse(dated).success).toBe(true);
    expect(statsBooksQuerySchema.safeParse({}).success).toBe(false);
    expect(statsBooksQuerySchema.safeParse({ genre: 'fantasy', author }).success).toBe(false);
  });

  it('refuses a half period, a reversed one and an author that is not an id', () => {
    for (const query of [
      { genre: 'fantasy', from: '2026-01-01' },
      { genre: 'fantasy', from: '2026-02-01', to: '2026-01-01' },
      { author: 'ana' },
    ]) {
      expect(statsBooksQuerySchema.safeParse(query).success).toBe(false);
    }
  });
});
