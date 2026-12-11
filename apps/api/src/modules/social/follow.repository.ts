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

  /** Removes the follow and the pending request of the pair, if any. */
  async clear(followerId: string, targetId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.follow.deleteMany({ where: { followerId, followingId: targetId } }),
      this.prisma.followRequest.deleteMany({ where: { requesterId: followerId, targetId } }),
    ]);
  }
}

export const relationshipOf = (relation: {
  isFollowing: boolean;
  hasPendingRequest: boolean;
}): ProfileRelationship =>
  relation.isFollowing ? 'FOLLOWING' : relation.hasPendingRequest ? 'REQUESTED' : 'NONE';
