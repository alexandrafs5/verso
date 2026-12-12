import { describe, expect, it } from 'vitest';
import {
  followAcceptedDraft,
  followRequestDraft,
  importFinishedDraft,
  manualBookApprovedDraft,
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

  it('addresses an approved manual book to its creator, with no actor', () => {
    expect(manualBookApprovedDraft({ workId: 'w1', title: 'My Book', creatorId: 'c' })).toEqual({
      userId: 'c',
      type: 'MANUAL_BOOK_APPROVED',
      actorId: null,
      data: { workId: 'w1', title: 'My Book' },
    });
  });

  it('writes nothing when the creator is gone', () => {
    expect(manualBookApprovedDraft({ workId: 'w1', title: 'T', creatorId: null })).toBeNull();
  });

  it('tells the owner of a finished import, with no actor', () => {
    expect(importFinishedDraft({ userId: 'u', importJobId: 'j1' })).toEqual({
      userId: 'u',
      type: 'IMPORT_FINISHED',
      actorId: null,
      data: { importId: 'j1' },
    });
  });
});
