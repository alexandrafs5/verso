import { describe, expect, it } from 'vitest';
import { favoritesBodySchema, followResponseSchema } from './follows';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('favoritesBodySchema', () => {
  it('accepts zero to four distinct local ids', () => {
    expect(favoritesBodySchema.safeParse({ workRefs: [] }).success).toBe(true);
    expect(favoritesBodySchema.safeParse({ workRefs: [id(1), id(2), id(3), id(4)] }).success).toBe(
      true,
    );
  });

  it('refuses five, a repeat and a catalog ref', () => {
    expect(favoritesBodySchema.safeParse({ workRefs: [1, 2, 3, 4, 5].map(id) }).success).toBe(false);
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
