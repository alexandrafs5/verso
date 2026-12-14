import { describe, expect, it } from 'vitest';
import {
  notificationListQuerySchema,
  notificationListResponseSchema,
  unreadCountResponseSchema,
} from './notifications';

describe('notificationListQuerySchema', () => {
  it('defaults the limit to 20 and accepts a cursor', () => {
    expect(notificationListQuerySchema.parse({})).toEqual({ limit: 20 });
    expect(notificationListQuerySchema.parse({ cursor: 'abc', limit: '10' })).toEqual({
      cursor: 'abc',
      limit: 10,
    });
  });

  it('refuses a limit outside 1 to 50 and an empty cursor', () => {
    expect(notificationListQuerySchema.safeParse({ limit: '0' }).success).toBe(false);
    expect(notificationListQuerySchema.safeParse({ limit: '51' }).success).toBe(false);
    expect(notificationListQuerySchema.safeParse({ cursor: '' }).success).toBe(false);
  });
});

describe('notificationListResponseSchema', () => {
  const base = { id: 'n1', data: {}, readAt: null, createdAt: '2026-12-11T10:00:00.000Z' };

  it('accepts a user row and a system row', () => {
    const actor = { id: 'u1', username: 'ana', name: 'Ana', image: null };
    const res = notificationListResponseSchema.safeParse({
      items: [
        { ...base, type: 'FOLLOW_REQUEST', actor, data: { requestId: 'r1' } },
        { ...base, id: 'n2', type: 'IMPORT_FINISHED', actor: null, data: { importId: 'i1' } },
      ],
      nextCursor: null,
    });
    expect(res.success).toBe(true);
  });

  it('refuses an unknown type', () => {
    expect(
      notificationListResponseSchema.safeParse({
        items: [{ ...base, type: 'LIKE', actor: null }],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });
});

describe('unreadCountResponseSchema', () => {
  it('accepts zero and refuses a negative count', () => {
    expect(unreadCountResponseSchema.safeParse({ count: 0 }).success).toBe(true);
    expect(unreadCountResponseSchema.safeParse({ count: -1 }).success).toBe(false);
  });
});
