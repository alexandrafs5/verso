import type { ProfileHeader } from '@verso/shared';
import { describe, expect, it } from 'vitest';
import { withRelationship } from './use-profile';

const header: ProfileHeader = {
  username: 'ana',
  name: 'Ana',
  image: null,
  bio: null,
  profileVisibility: 'PUBLIC',
  followerCount: 3,
  followingCount: 1,
  booksReadThisYear: 0,
  relationship: 'NONE',
  canViewContent: true,
  favorites: [],
};

describe('withRelationship', () => {
  it('adds a follower when the viewer starts following', () => {
    expect(withRelationship(header, 'FOLLOWING')).toMatchObject({
      relationship: 'FOLLOWING',
      followerCount: 4,
    });
  });

  it('removes one when the viewer stops following', () => {
    const following = { ...header, relationship: 'FOLLOWING' as const };
    expect(withRelationship(following, 'NONE')).toMatchObject({
      relationship: 'NONE',
      followerCount: 2,
    });
  });

  it('keeps the count for a request and for a cancelled request', () => {
    expect(withRelationship(header, 'REQUESTED').followerCount).toBe(3);
    const requested = { ...header, relationship: 'REQUESTED' as const };
    expect(withRelationship(requested, 'NONE').followerCount).toBe(3);
  });

  it('never goes below zero', () => {
    const empty = { ...header, relationship: 'FOLLOWING' as const, followerCount: 0 };
    expect(withRelationship(empty, 'NONE').followerCount).toBe(0);
  });
});
