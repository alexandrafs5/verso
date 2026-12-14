import { describe, expect, it } from 'vitest';
import {
  logSessionBodySchema,
  sessionListQuerySchema,
  SESSION_PAGE_MAX,
  SESSION_PAGE_SIZE,
  updateSessionBodySchema,
} from './sessions';

describe('logSessionBodySchema', () => {
  it('takes a page or a percentBp, with an optional date', () => {
    expect(logSessionBodySchema.safeParse({ page: 150 }).success).toBe(true);
    expect(
      logSessionBodySchema.safeParse({ percentBp: 2500, localDate: '2026-12-01' }).success,
    ).toBe(true);
    expect(logSessionBodySchema.safeParse({ page: 0 }).success).toBe(true);
  });

  it.each([{}, { localDate: '2026-12-01' }, { page: 1, percentBp: 100 }])('rejects %j', (body) => {
    expect(logSessionBodySchema.safeParse(body).success).toBe(false);
  });

  it.each([{ page: -1 }, { page: 1.5 }, { percentBp: 10_001 }, { percentBp: -1 }])(
    'rejects %j',
    (body) => {
      expect(logSessionBodySchema.safeParse(body).success).toBe(false);
    },
  );

  it.each(['2026-13-01', '0000-01-01', 'yesterday'])('rejects the date %s', (localDate) => {
    expect(logSessionBodySchema.safeParse({ page: 1, localDate }).success).toBe(false);
  });
});

describe('updateSessionBodySchema', () => {
  it.each([
    { localDate: '2026-12-01' },
    { page: 10 },
    { percentBp: 10 },
    { page: 1, localDate: '2026-12-01' },
  ])('accepts %j', (body) => {
    expect(updateSessionBodySchema.safeParse(body).success).toBe(true);
  });

  it.each([{}, { page: 1, percentBp: 100 }])('rejects %j', (body) => {
    expect(updateSessionBodySchema.safeParse(body).success).toBe(false);
  });
});

describe('sessionListQuerySchema', () => {
  it('defaults and bounds the limit', () => {
    expect(sessionListQuerySchema.parse({}).limit).toBe(SESSION_PAGE_SIZE);
    expect(sessionListQuerySchema.safeParse({ limit: SESSION_PAGE_MAX + 1 }).success).toBe(false);
    expect(sessionListQuerySchema.safeParse({ limit: 0 }).success).toBe(false);
  });
});
