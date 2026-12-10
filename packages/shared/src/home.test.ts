import { describe, expect, it } from 'vitest';
import { homeLineSchema, homeResponseSchema } from './home.js';

const streak = {
  current: 0,
  longest: 0,
  last7: Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-0${i + 1}`, read: false })),
};

const empty = {
  displayName: 'Ale',
  timeOfDay: 'MORNING',
  line: null,
  libraryTotal: 0,
  reading: [],
  streak,
  goal: { year: 2026, target: null, finished: 0 },
  month: { pagesRead: 0, booksFinished: 0, avgPagesPerDay: 0 },
  highlights: [],
  wantToRead: { items: [], total: 0 },
};

describe('homeLineSchema', () => {
  it('accepts each kind', () => {
    expect(homeLineSchema.safeParse({ kind: 'STREAK', days: 1 }).success).toBe(true);
    expect(homeLineSchema.safeParse({ kind: 'PAGES_LEFT', title: 'X', pages: 40 }).success).toBe(
      true,
    );
    expect(homeLineSchema.safeParse({ kind: 'NOT_LOGGED_TODAY' }).success).toBe(true);
  });

  it('rejects a zero-day streak, no pages left and an unknown kind', () => {
    expect(homeLineSchema.safeParse({ kind: 'STREAK', days: 0 }).success).toBe(false);
    expect(homeLineSchema.safeParse({ kind: 'PAGES_LEFT', title: 'X', pages: 0 }).success).toBe(
      false,
    );
    expect(homeLineSchema.safeParse({ kind: 'OTHER' }).success).toBe(false);
  });
});

describe('homeResponseSchema', () => {
  it('accepts the payload of a new user', () => {
    expect(homeResponseSchema.safeParse(empty).success).toBe(true);
  });

  it('rejects a bad time of day, a negative count and a goal of 0', () => {
    expect(homeResponseSchema.safeParse({ ...empty, timeOfDay: 'NOON' }).success).toBe(false);
    expect(homeResponseSchema.safeParse({ ...empty, libraryTotal: -1 }).success).toBe(false);
    expect(
      homeResponseSchema.safeParse({ ...empty, goal: { year: 2026, target: 0, finished: 0 } })
        .success,
    ).toBe(false);
  });

  it('caps the highlights at 3', () => {
    const highlight = {
      id: '0192d1c0-0000-7000-8000-000000000001',
      userBookId: '0192d1c0-0000-7000-8000-000000000002',
      title: 'T',
      text: 'A line',
      page: null,
      percentBp: 5000,
    };
    const three = Array.from({ length: 3 }, () => highlight);
    expect(homeResponseSchema.safeParse({ ...empty, highlights: three }).success).toBe(true);
    expect(
      homeResponseSchema.safeParse({ ...empty, highlights: [...three, highlight] }).success,
    ).toBe(false);
  });

  it('caps the Want to read row at 12', () => {
    const item = {
      userBookId: '0192d1c0-0000-7000-8000-000000000001',
      workRef: '0192d1c0-0000-7000-8000-000000000002',
      title: 'T',
      authors: [],
      coverUrl: null,
    };
    const twelve = Array.from({ length: 12 }, () => item);
    expect(
      homeResponseSchema.safeParse({ ...empty, wantToRead: { items: twelve, total: 12 } }).success,
    ).toBe(true);
    expect(
      homeResponseSchema.safeParse({
        ...empty,
        wantToRead: { items: [...twelve, item], total: 13 },
      }).success,
    ).toBe(false);
  });
});
