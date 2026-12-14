import type { Visibility } from '@verso/shared';

export type FollowDecision =
  | { action: 'FOLLOW' }
  | { action: 'REQUEST' }
  | { action: 'NONE'; state: 'FOLLOWING' | 'REQUESTED' }
  | { action: 'REJECT'; reason: 'SELF_FOLLOW' };

/** Who may follow whom. Unfollow, cancel and remove follower are plain deletes: no decision. */
export class FollowPolicy {
  /** A repeated follow writes nothing, so a double click is harmless. */
  follow(
    followerId: string,
    target: { id: string; profileVisibility: Visibility },
    relation: { isFollowing: boolean; hasPendingRequest: boolean },
  ): FollowDecision {
    if (followerId === target.id) return { action: 'REJECT', reason: 'SELF_FOLLOW' };
    if (relation.isFollowing) return { action: 'NONE', state: 'FOLLOWING' };
    if (relation.hasPendingRequest) return { action: 'NONE', state: 'REQUESTED' };
    return { action: target.profileVisibility === 'PUBLIC' ? 'FOLLOW' : 'REQUEST' };
  }

  /** Opening a private profile accepts everyone who was waiting. */
  acceptsPendingRequests(from: Visibility, to: Visibility): boolean {
    return from === 'PRIVATE' && to === 'PUBLIC';
  }
}
