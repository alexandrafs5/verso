import { describe, expect, it } from 'vitest';
import { FollowPolicy } from './follow-policy.js';

const policy = new FollowPolicy();
const publicTarget = { id: 'target', profileVisibility: 'PUBLIC' as const };
const privateTarget = { id: 'target', profileVisibility: 'PRIVATE' as const };
const none = { isFollowing: false, hasPendingRequest: false };

describe('FollowPolicy', () => {
  it('rejects a self-follow before anything else', () => {
    expect(
      policy.follow('target', privateTarget, { isFollowing: true, hasPendingRequest: true }),
    ).toEqual({ action: 'REJECT', reason: 'SELF_FOLLOW' });
  });

  it.each([publicTarget, privateTarget])(
    'does nothing when already following a $profileVisibility profile',
    (target) => {
      expect(policy.follow('me', target, { ...none, isFollowing: true })).toEqual({
        action: 'NONE',
        state: 'FOLLOWING',
      });
    },
  );

  it.each([publicTarget, privateTarget])(
    'does nothing when a request to a $profileVisibility profile is pending',
    (target) => {
      expect(policy.follow('me', target, { ...none, hasPendingRequest: true })).toEqual({
        action: 'NONE',
        state: 'REQUESTED',
      });
    },
  );

  it('follows a public profile', () => {
    expect(policy.follow('me', publicTarget, none)).toEqual({ action: 'FOLLOW' });
  });

  it('requests to follow a private profile', () => {
    expect(policy.follow('me', privateTarget, none)).toEqual({ action: 'REQUEST' });
  });

  it.each([
    ['PRIVATE', 'PUBLIC', true],
    ['PRIVATE', 'PRIVATE', false],
    ['PUBLIC', 'PRIVATE', false],
    ['PUBLIC', 'PUBLIC', false],
  ] as const)('from %s to %s accepts pending requests: %s', (from, to, accepts) => {
    expect(policy.acceptsPendingRequests(from, to)).toBe(accepts);
  });
});
