import { describe, expect, it } from 'vitest';
import {
  followAcceptedDraft,
  followRequestDraft,
  newFollowerDraft,
} from './notification-drafts.js';

describe('notification drafts', () => {
  it('addresses a request to the target, with the request id', () => {
    expect(followRequestDraft({ requesterId: 'a', targetId: 'b', requestId: 'r1' })).toEqual({
      userId: 'b',
      type: 'FOLLOW_REQUEST',
      actorId: 'a',
      data: { requestId: 'r1' },
    });
  });

  it('addresses a new follower to the followed user', () => {
    expect(newFollowerDraft({ followerId: 'a', followingId: 'b' })).toEqual({
      userId: 'b',
      type: 'NEW_FOLLOWER',
      actorId: 'a',
      data: {},
    });
  });

  it('addresses an accepted request to the requester, caused by the owner', () => {
    expect(followAcceptedDraft({ followerId: 'a', followingId: 'b' })).toEqual({
      userId: 'a',
      type: 'FOLLOW_ACCEPTED',
      actorId: 'b',
      data: {},
    });
  });

  it('makes no notification for yourself', () => {
    expect(followRequestDraft({ requesterId: 'a', targetId: 'a', requestId: 'r' })).toBeNull();
    expect(newFollowerDraft({ followerId: 'a', followingId: 'a' })).toBeNull();
    expect(followAcceptedDraft({ followerId: 'a', followingId: 'a' })).toBeNull();
  });
});
