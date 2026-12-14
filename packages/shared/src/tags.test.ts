import { describe, expect, it } from 'vitest';
import {
  createTagBodySchema,
  setBookTagsBodySchema,
  TAG_NAME_MAX,
  TAGS_PER_USER_MAX,
  tagNameSchema,
  updateTagBodySchema,
} from './tags';

const UUID = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

describe('tagNameSchema', () => {
  it('trims and collapses inner whitespace', () => {
    expect(tagNameSchema.parse('  Latin \t\n  America ')).toBe('Latin America');
  });

  it('counts the length after trimming', () => {
    expect(tagNameSchema.parse(` ${'a'.repeat(TAG_NAME_MAX)} `)).toHaveLength(TAG_NAME_MAX);
    expect(tagNameSchema.safeParse('a'.repeat(TAG_NAME_MAX + 1)).success).toBe(false);
  });

  it.each(['', '   '])('rejects %j', (name) => {
    expect(tagNameSchema.safeParse(name).success).toBe(false);
  });
});

describe('createTagBodySchema', () => {
  it('needs a name and a known color', () => {
    expect(createTagBodySchema.parse({ name: 'Favorites', color: 'WINE' })).toEqual({
      name: 'Favorites',
      color: 'WINE',
    });
    expect(createTagBodySchema.safeParse({ name: 'Favorites' }).success).toBe(false);
    expect(createTagBodySchema.safeParse({ name: 'Favorites', color: 'PINK' }).success).toBe(false);
  });
});

describe('updateTagBodySchema', () => {
  it.each([{ name: 'New' }, { color: 'NAVY' }, { name: 'New', color: 'NAVY' }])(
    'accepts %j',
    (body) => {
      expect(updateTagBodySchema.parse(body)).toEqual(body);
    },
  );

  it.each([{}, { name: ' ' }, { color: 'PINK' }])('rejects %j', (body) => {
    expect(updateTagBodySchema.safeParse(body).success).toBe(false);
  });
});

describe('setBookTagsBodySchema', () => {
  it('accepts an empty set and the maximum', () => {
    expect(setBookTagsBodySchema.parse({ tagIds: [] })).toEqual({ tagIds: [] });
    const full = Array.from({ length: TAGS_PER_USER_MAX }, () => UUID);
    expect(setBookTagsBodySchema.safeParse({ tagIds: full }).success).toBe(true);
  });

  it.each([
    {},
    { tagIds: ['not-a-uuid'] },
    { tagIds: Array.from({ length: TAGS_PER_USER_MAX + 1 }, () => UUID) },
  ])('rejects %#', (body) => {
    expect(setBookTagsBodySchema.safeParse(body).success).toBe(false);
  });
});
