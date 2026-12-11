import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infra/prisma/prisma.service.js';

const ownerSelect = {
  id: true,
  username: true,
  name: true,
  image: true,
  bio: true,
  profileVisibility: true,
  defaultAnnotationVisibility: true,
  timeZone: true,
} as const;

/**
 * Read only (SPEC 41). The third recorded exception to module boundaries: it reads the user,
 * social, library, catalog, reading, annotation and review tables for the profile routes. Every
 * query is filtered by the profile owner.
 */
@Injectable()
export class ProfilesRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** The column is citext, so the match ignores case. Only onboarded users have a profile. */
  findOwner(username: string) {
    return this.prisma.user.findFirst({
      where: { username, onboardingCompletedAt: { not: null } },
      select: ownerSelect,
    });
  }

  async isFollowing(followerId: string, followingId: string): Promise<boolean> {
    return (await this.prisma.follow.count({ where: { followerId, followingId } })) > 0;
  }

  async hasPendingRequest(requesterId: string, targetId: string): Promise<boolean> {
    return (await this.prisma.followRequest.count({ where: { requesterId, targetId } })) > 0;
  }

  async followCounts(userId: string): Promise<{ followers: number; following: number }> {
    const [followers, following] = await Promise.all([
      this.prisma.follow.count({ where: { followingId: userId } }),
      this.prisma.follow.count({ where: { followerId: userId } }),
    ]);
    return { followers, following };
  }

  /** FINISHED readings dated in the year, hidden and archived books included, as the goal does. */
  countFinished(userId: string, year: string): Promise<number> {
    return this.prisma.reading.count({
      where: {
        state: 'FINISHED',
        finishedOn: { gte: new Date(`${year}-01-01`), lte: new Date(`${year}-12-31`) },
        userBook: { userId },
      },
    });
  }
}
