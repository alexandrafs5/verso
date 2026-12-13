import { describe, expect, it } from 'vitest';
import {
  favoritesBodySchema,
  followListResponseSchema,
  followRequestsResponseSchema,
  followResponseSchema,
} from './follows';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('favoritesBodySchema', () => {
  it('accepts zero to four distinct local ids', () => {
    expect(favoritesBodySchema.safeParse({ workRefs: [] }).success).toBe(true);
    expect(favoritesBodySchema.safeParse({ workRefs: [id(1), id(2), id(3), id(4)] }).success).toBe(
      true,
    );
  });

  it('refuses five, a repeat and a catalog ref', () => {
    expect(favoritesBodySchema.safeParse({ workRefs: [1, 2, 3, 4, 5].map(id) }).success).toBe(
      false,
    );
    expect(favoritesBodySchema.safeParse({ workRefs: [id(1), id(1)] }).success).toBe(false);
    expect(favoritesBodySchema.safeParse({ workRefs: ['ol:OL1W'] }).success).toBe(false);
  });
});

describe('followResponseSchema', () => {
  it('accepts a relationship and refuses an unknown one', () => {
    expect(followResponseSchema.safeParse({ relationship: 'REQUESTED' }).success).toBe(true);
    expect(followResponseSchema.safeParse({ relationship: 'BLOCKED' }).success).toBe(false);
  });
});

describe('follow list schemas', () => {
  const item = { id: 'u1', username: 'ana', name: 'Ana', image: null };

  it('accepts a page with and without a next cursor', () => {
    expect(followListResponseSchema.safeParse({ items: [item], nextCursor: 'abc' }).success).toBe(
      true,
    );
    expect(followListResponseSchema.safeParse({ items: [], nextCursor: null }).success).toBe(true);
  });

  it('needs the request id and date on a request row', () => {
    expect(followRequestsResponseSchema.safeParse({ items: [item] }).success).toBe(false);
    expect(
      followRequestsResponseSchema.safeParse({
        items: [{ ...item, requestId: 'r1', createdAt: '2026-12-11T10:00:00.000Z' }],
      }).success,
    ).toBe(true);
  });
});
