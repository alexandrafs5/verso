import { describe, expect, it } from 'vitest';
import { nextReviewStatus } from './review-transition';

describe('nextReviewStatus', () => {
  it('moves a PENDING book to the status of the action', () => {
    expect(nextReviewStatus('PENDING', 'approve')).toBe('APPROVED');
    expect(nextReviewStatus('PENDING', 'reject')).toBe('REJECTED');
    expect(nextReviewStatus('PENDING', 'merge')).toBe('MERGED');
  });

  it.each(['NONE', 'APPROVED', 'REJECTED', 'MERGED'] as const)(
    'refuses every action from %s',
    (status) => {
      expect(nextReviewStatus(status, 'approve')).toBeNull();
      expect(nextReviewStatus(status, 'reject')).toBeNull();
      expect(nextReviewStatus(status, 'merge')).toBeNull();
    },
  );
});
