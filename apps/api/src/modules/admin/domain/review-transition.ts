export type ReviewAction = 'approve' | 'reject' | 'merge';
export type ReviewStatusName = 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'MERGED';

const NEXT: Record<ReviewAction, 'APPROVED' | 'REJECTED' | 'MERGED'> = {
  approve: 'APPROVED',
  reject: 'REJECTED',
  merge: 'MERGED',
};

/** The review status after an admin action, or null when the action is not allowed (SPEC 51). */
export function nextReviewStatus(
  current: ReviewStatusName,
  action: ReviewAction,
): 'APPROVED' | 'REJECTED' | 'MERGED' | null {
  return current === 'PENDING' ? NEXT[action] : null;
}
