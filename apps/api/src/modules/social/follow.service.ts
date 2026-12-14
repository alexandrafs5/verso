import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ErrorCode, type FollowRequestsResponse, type FollowResponse } from '@verso/shared';
import { v7 as uuidv7 } from 'uuid';
import { ApiException } from '../../common/api-exception.js';
import {
  emitFollowAccepted,
  emitFollowCreated,
  emitFollowRemoved,
  emitFollowRequestCancelled,
  emitFollowRequestDeclined,
  emitFollowRequested,
} from '../../common/events/follow-events.js';
import { isUniqueViolation } from '../../infra/prisma/unique-violation.js';
import type { AuthUser } from '../auth/index.js';
import { FollowPolicy } from './domain/follow-policy.js';
import { type FollowTarget, FollowRepository, relationshipOf } from './follow.repository.js';

/** Follow, request, unfollow and cancel. Every method acts on the session user. */
@Injectable()
export class FollowService {
  constructor(
    @Inject(FollowRepository) private readonly repo: FollowRepository,
    @Inject(FollowPolicy) private readonly policy: FollowPolicy,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
  ) {}

  /** Follows a public profile or asks to follow a private one. A repeat writes nothing. */
  async follow(user: AuthUser, username: string): Promise<FollowResponse> {
    const target = await this.target(user, username);
    const relation = await this.repo.relation(user.id, target.id);
    const decision = this.policy.follow(user.id, target, relation);
    if (decision.action === 'REJECT') throw selfFollow();
    if (decision.action === 'NONE') return { relationship: decision.state };

    const asked = decision.action === 'REQUEST';
    const requestId = uuidv7();
    try {
      if (asked) await this.repo.createRequest(requestId, user.id, target.id);
      else await this.repo.createFollow(user.id, target.id);
    } catch (error) {
      // A parallel call wrote the same pair first: this one is the repeat.
      if (!isUniqueViolation(error)) throw error;
      return { relationship: relationshipOf(await this.repo.relation(user.id, target.id)) };
    }
    // After the write has committed: a listener error never turns it into a failure.
    if (asked) {
      await emitFollowRequested(this.events, {
        requesterId: user.id,
        targetId: target.id,
        requestId,
      });
      return { relationship: 'REQUESTED' };
    }
    await emitFollowCreated(this.events, { followerId: user.id, followingId: target.id });
    return { relationship: 'FOLLOWING' };
  }

  /** Unfollows, or cancels a pending request. Nothing to remove is the same answer. */
  async unfollow(user: AuthUser, username: string): Promise<FollowResponse> {
    const target = await this.target(user, username);
    if (await this.repo.clear(user.id, target.id)) {
      await emitFollowRequestCancelled(this.events, { requesterId: user.id, targetId: target.id });
    }
    return { relationship: 'NONE' };
  }

  /** The caller's pending requests, newest first. */
  async requests(user: AuthUser): Promise<FollowRequestsResponse> {
    const rows = await this.repo.listRequests(user.id);
    return {
      // An onboarded account always has a username; a row without one has no profile to link to.
      items: rows.flatMap((row) =>
        row.requester.username === null
          ? []
          : [
              {
                id: row.requester.id,
                username: row.requester.username,
                name: row.requester.name,
                image: row.requester.image,
                requestId: row.id,
                createdAt: row.createdAt.toISOString(),
              },
            ],
      ),
    };
  }

  /** Accepts a request to follow the caller. 404 for a missing one or one addressed to someone else. */
  async accept(user: AuthUser, requestId: string): Promise<void> {
    const followerId = await this.repo.acceptRequest(requestId, user.id);
    if (followerId === null) throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
    await emitFollowAccepted(this.events, { followerId, followingId: user.id });
  }

  /** Declines a request to follow the caller. The requester is not told; only the event fires (SPEC 48). */
  async decline(user: AuthUser, requestId: string): Promise<void> {
    const requesterId = await this.repo.declineRequest(requestId, user.id);
    if (requesterId === null) throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
    await emitFollowRequestDeclined(this.events, { requesterId, targetId: user.id });
  }

  /** The profile turned public: every pending request becomes a follow (SPEC 43). Idempotent. */
  async acceptAllPending(userId: string): Promise<void> {
    const followerIds = await this.repo.acceptAllRequests(userId);
    for (const followerId of followerIds) {
      await emitFollowAccepted(this.events, { followerId, followingId: userId });
    }
  }

  /** Removes a follower without blocking. Nothing to remove is the same answer. */
  async removeFollower(user: AuthUser, followerId: string): Promise<void> {
    if (followerId === user.id) throw selfFollow();
    if (await this.repo.removeFollower(followerId, user.id)) {
      await emitFollowRemoved(this.events, { followerId, followingId: user.id });
    }
  }

  private async target(user: AuthUser, username: string): Promise<FollowTarget> {
    const target = await this.repo.findTarget(username);
    if (!target) throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
    if (target.id === user.id) throw selfFollow();
    return target;
  }
}

const selfFollow = () => new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.CANNOT_FOLLOW_SELF);
