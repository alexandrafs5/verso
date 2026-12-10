import { describe, expect, it } from 'vitest';
import { putReviewBodySchema, REVIEW_BODY_MAX } from './reviews';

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
