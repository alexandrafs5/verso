import { describe, expect, it } from 'vitest';
import {
  normalizeUserQuery,
  searchUsersQuerySchema,
  userSearchResponseSchema,
} from './user-search';

describe('normalizeUserQuery', () => {
  it('trims and removes one leading @', () => {
    expect(normalizeUserQuery('  @ali ')).toBe('ali');
    expect(normalizeUserQuery('@@ali')).toBe('@ali');
    expect(normalizeUserQuery('ali@x')).toBe('ali@x');
  });
});

describe('searchUsersQuerySchema', () => {
  it('normalizes q and defaults the limit', () => {
    expect(searchUsersQuerySchema.parse({ q: ' @Ali ' })).toEqual({ q: 'Ali', limit: 24 });
  });

  it('refuses under 2 characters, also after removing the @', () => {
    expect(searchUsersQuerySchema.safeParse({ q: 'a' }).success).toBe(false);
    expect(searchUsersQuerySchema.safeParse({ q: '@a' }).success).toBe(false);
    expect(searchUsersQuerySchema.safeParse({ q: '   ' }).success).toBe(false);
    expect(searchUsersQuerySchema.safeParse({}).success).toBe(false);
  });

  it('refuses a text over the maximum and a bad limit or cursor', () => {
    expect(searchUsersQuerySchema.safeParse({ q: 'a'.repeat(201) }).success).toBe(false);
    expect(searchUsersQuerySchema.safeParse({ q: 'ab', limit: '0' }).success).toBe(false);
    expect(searchUsersQuerySchema.safeParse({ q: 'ab', limit: '61' }).success).toBe(false);
    expect(searchUsersQuerySchema.safeParse({ q: 'ab', cursor: '' }).success).toBe(false);
  });
});

describe('userSearchResponseSchema', () => {
  it('accepts a page and refuses an unknown visibility', () => {
    const item = { id: 'u1', username: 'ali', name: 'Ali', image: null };
    expect(
      userSearchResponseSchema.safeParse({
        items: [{ ...item, profileVisibility: 'PRIVATE' }],
        nextCursor: null,
        total: 1,
      }).success,
    ).toBe(true);
    expect(
      userSearchResponseSchema.safeParse({
        items: [{ ...item, profileVisibility: 'FRIENDS' }],
        nextCursor: null,
        total: 1,
      }).success,
    ).toBe(false);
  });
});
