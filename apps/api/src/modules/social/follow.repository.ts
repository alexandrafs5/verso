import { Inject, Injectable } from '@nestjs/common';
import type { ProfileRelationship, Visibility } from '@verso/shared';
import { PrismaService } from '../../infra/prisma/prisma.service.js';

export type FollowTarget = { id: string; profileVisibility: Visibility };

/** Prisma only. Writes the follow and follow request rows; the reads of SPEC 41 stay apart. */
@Injectable()
export class FollowRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** The column is citext, so the match ignores case. Only onboarded users can be followed. */
  findTarget(username: string): Promise<FollowTarget | null> {
    return this.prisma.user.findFirst({
      where: { username, onboardingCompletedAt: { not: null } },
      select: { id: true, profileVisibility: true },
    });
  }

  async relation(
    followerId: string,
    targetId: string,
  ): Promise<{ isFollowing: boolean; hasPendingRequest: boolean }> {
    const [follows, requests] = await Promise.all([
      this.prisma.follow.count({ where: { followerId, followingId: targetId } }),
      this.prisma.followRequest.count({ where: { requesterId: followerId, targetId } }),
    ]);
    return { isFollowing: follows > 0, hasPendingRequest: requests > 0 };
  }

  async createFollow(followerId: string, followingId: string): Promise<void> {
    await this.prisma.follow.create({ data: { followerId, followingId } });
  }

  async createRequest(id: string, requesterId: string, targetId: string): Promise<void> {
    await this.prisma.followRequest.create({ data: { id, requesterId, targetId } });
  }

  /** The pending requests to `targetId`, newest first. Only finished accounts are listed. */
  listRequests(targetId: string): Promise<PendingRequestRow[]> {
    return this.prisma.followRequest.findMany({
      where: { targetId, requester: { onboardingCompletedAt: { not: null } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        createdAt: true,
        requester: { select: { id: true, username: true, name: true, image: true } },
      },
    });
  }

  /**
   * Turns the request into a follow. Deleting the request is the claim: of two parallel calls only
   * one deletes a row. Returns the requester id, or null when there is no such request for the target.
   */
  acceptRequest(id: string, targetId: string): Promise<string | null> {
    return this.prisma.$transaction(async (tx) => {
      const request = await tx.followRequest.findFirst({
        where: { id, targetId },
        select: { requesterId: true },
      });
      if (!request) return null;
      const { count } = await tx.followRequest.deleteMany({ where: { id, targetId } });
      if (count === 0) return null;
      await tx.follow.createMany({
        data: [{ followerId: request.requesterId, followingId: targetId }],
        skipDuplicates: true,
      });
      return request.requesterId;
    });
  }

  /**
   * Accepts every pending request to `targetId` in one transaction. Returns the requester ids it
   * turned into follows. Safe to run twice: the second run finds nothing.
   */
  acceptAllRequests(targetId: string): Promise<string[]> {
    return this.prisma.$transaction(async (tx) => {
      const pending = await tx.followRequest.findMany({
        where: { targetId },
        select: { id: true, requesterId: true },
      });
      if (pending.length === 0) return [];
      const { count } = await tx.followRequest.deleteMany({
        where: { id: { in: pending.map(({ id }) => id) } },
      });
      if (count !== pending.length) throw new Error('Follow requests changed during accept all');
      await tx.follow.createMany({
        data: pending.map(({ requesterId }) => ({
          followerId: requesterId,
          followingId: targetId,
        })),
        skipDuplicates: true,
      });
      return pending.map(({ requesterId }) => requesterId);
    });
  }

  /** The requester id when a request was deleted, else null. */
  async declineRequest(id: string, targetId: string): Promise<string | null> {
    return this.prisma.$transaction(async (tx) => {
      const request = await tx.followRequest.findFirst({
        where: { id, targetId },
        select: { requesterId: true },
      });
      if (!request) return null;
      const { count } = await tx.followRequest.deleteMany({ where: { id, targetId } });
      return count > 0 ? request.requesterId : null;
    });
  }

  /** True when a follow was deleted. */
  async removeFollower(followerId: string, followingId: string): Promise<boolean> {
    const { count } = await this.prisma.follow.deleteMany({ where: { followerId, followingId } });
    return count > 0;
  }

  /** Removes the follow and the pending request of the pair, if any. True when a request went. */
  async clear(followerId: string, targetId: string): Promise<boolean> {
    const [, requests] = await this.prisma.$transaction([
      this.prisma.follow.deleteMany({ where: { followerId, followingId: targetId } }),
      this.prisma.followRequest.deleteMany({ where: { requesterId: followerId, targetId } }),
    ]);
    return requests.count > 0;
  }
}

export type PendingRequestRow = {
  id: string;
  createdAt: Date;
  requester: { id: string; username: string | null; name: string; image: string | null };
};

export const relationshipOf = (relation: {
  isFollowing: boolean;
  hasPendingRequest: boolean;
}): ProfileRelationship =>
  relation.isFollowing ? 'FOLLOWING' : relation.hasPendingRequest ? 'REQUESTED' : 'NONE';
