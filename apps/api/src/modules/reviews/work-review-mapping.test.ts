import { describe, expect, it } from 'vitest';
import type { WorkReviewRow } from './reviews.repository.js';
import { toWorkReview } from './reviews.service.js';

const row = (overrides: Partial<WorkReviewRow> = {}): WorkReviewRow => ({
  id: '01a267f4-add4-75c6-8d8c-560af39854c9',
  body: 'Loved it',
  containsSpoilers: false,
  createdAt: new Date('2026-01-01T10:00:00Z'),
  updatedAt: new Date('2026-01-02T10:00:00Z'),
  user: {
    id: 'u1',
    username: 'ada',
    name: 'Ada',
    image: null,
    profileVisibility: 'PUBLIC',
  },
  userBook: { rating: 80, hiddenFromProfile: false },
  ...overrides,
});

describe('toWorkReview', () => {
  it('maps the author, the rating and the dates, and drops internal ids', () => {
    expect(toWorkReview(row())).toEqual({
      id: '01a267f4-add4-75c6-8d8c-560af39854c9',
      author: { username: 'ada', name: 'Ada', image: null },
      rating: 80,
      body: 'Loved it',
      containsSpoilers: false,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-02T10:00:00.000Z',
    });
  });

  it('hides the text behind the warning when a public review never answered', () => {
    expect(toWorkReview(row({ containsSpoilers: null }))?.containsSpoilers).toBe(true);
  });

  it('leaves out an author without a username', () => {
    const base = row();
    expect(toWorkReview({ ...base, user: { ...base.user, username: null } })).toBeNull();
  });
});
