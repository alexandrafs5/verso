import { describe, expect, it } from 'vitest';
import {
  putReviewBodySchema,
  REVIEW_BODY_MAX,
  WORK_REVIEWS_PAGE_MAX,
  WORK_REVIEWS_PAGE_SIZE,
  workReviewsQuerySchema,
} from './reviews';

const valid = { body: 'Great', visibility: 'PRIVATE', containsSpoilers: null } as const;

describe('putReviewBodySchema', () => {
  it('trims the body and keeps line breaks', () => {
    expect(putReviewBodySchema.parse({ ...valid, body: '  a\n\nb  ' }).body).toBe('a\n\nb');
  });

  it('rejects a blank or oversized body', () => {
    expect(putReviewBodySchema.safeParse({ ...valid, body: '  ' }).success).toBe(false);
    const long = 'a'.repeat(REVIEW_BODY_MAX + 1);
    expect(putReviewBodySchema.safeParse({ ...valid, body: long }).success).toBe(false);
  });

  it('needs a spoiler answer only when public', () => {
    const published = { ...valid, visibility: 'PUBLIC' };
    expect(putReviewBodySchema.safeParse(published).success).toBe(false);
    expect(putReviewBodySchema.safeParse({ ...published, containsSpoilers: false }).success).toBe(
      true,
    );
    expect(putReviewBodySchema.safeParse(valid).success).toBe(true);
  });
});

describe('workReviewsQuerySchema', () => {
  it('defaults the page size and coerces the limit', () => {
    expect(workReviewsQuerySchema.parse({}).limit).toBe(WORK_REVIEWS_PAGE_SIZE);
    expect(workReviewsQuerySchema.parse({ limit: '5' }).limit).toBe(5);
  });

  it('rejects a limit out of range and an empty cursor', () => {
    expect(workReviewsQuerySchema.safeParse({ limit: '0' }).success).toBe(false);
    expect(
      workReviewsQuerySchema.safeParse({ limit: String(WORK_REVIEWS_PAGE_MAX + 1) }).success,
    ).toBe(false);
    expect(workReviewsQuerySchema.safeParse({ cursor: '' }).success).toBe(false);
  });
});
