import { Inject, Injectable } from '@nestjs/common';
import type { BookStatus, Visibility } from '@verso/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { ProfilePosition } from './domain/profile-cursor.js';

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

/** A page after the given item, newest first. */
export type ProfilePage = { after: ProfilePosition | null; limit: number };

const bookSelect = {
  edition: { select: { coverUrl: true } },
  work: {
    select: {
      id: true,
      title: true,
      authors: {
        orderBy: [{ position: 'asc' }, { authorId: 'asc' }],
        select: { author: { select: { name: true } } },
      },
    },
  },
} satisfies Prisma.UserBookSelect;

const librarySelect = {
  ...bookSelect,
  id: true,
  addedAt: true,
  status: true,
  rating: true,
  readings: { where: { state: 'FINISHED' }, select: { id: true } },
} satisfies Prisma.UserBookSelect;

const reviewSelect = {
  id: true,
  body: true,
  containsSpoilers: true,
  createdAt: true,
  updatedAt: true,
  userBook: { select: { ...bookSelect, rating: true } },
} satisfies Prisma.ReviewSelect;

export type ProfileReviewRow = Prisma.ReviewGetPayload<{ select: typeof reviewSelect }>;
const highlightSelect = {
  id: true,
  page: true,
  percentBp: true,
  text: true,
  visibility: true,
  createdAt: true,
  userBook: { select: { ...bookSelect, annotationVisibility: true } },
  notes: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, body: true, visibility: true, createdAt: true },
  },
} satisfies Prisma.AnnotationSelect;

export type ProfileHighlightRow = Prisma.AnnotationGetPayload<{ select: typeof highlightSelect }>;
export type ProfileBookRow = Prisma.UserBookGetPayload<{ select: typeof bookSelect }>;
export type ProfileLibraryRow = Prisma.UserBookGetPayload<{ select: typeof librarySelect }>;

/** The books that may show on a profile: neither hidden nor archived. */
const shownBooks = {
  hiddenFromProfile: false,
  archivedAt: null,
} satisfies Prisma.UserBookWhereInput;

/**
 * Read only (SPEC 41). The third recorded exception to module boundaries: it reads the user,
 * social, favorites, library, catalog, reading, annotation and review tables for the profile routes. Every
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

  /**
   * The pinned books in position order. A favorite whose book is hidden, archived or gone from
   * the library is left out; its row stays, so the favorite returns with the book.
   */
  async findFavorites(userId: string): Promise<ProfileBookRow[]> {
    const pinned = await this.prisma.profileFavorite.findMany({
      where: { userId },
      orderBy: { position: 'asc' },
      select: { workId: true },
    });
    if (pinned.length === 0) return [];
    const books = await this.prisma.userBook.findMany({
      where: { userId, ...shownBooks, workId: { in: pinned.map(({ workId }) => workId) } },
      select: bookSelect,
    });
    const byWork = new Map(books.map((book) => [book.work.id, book]));
    return pinned.flatMap(({ workId }) => byWork.get(workId) ?? []);
  }

  /** Newest added first. */
  findLibrary(
    userId: string,
    status: BookStatus | undefined,
    { after, limit }: ProfilePage,
  ): Promise<ProfileLibraryRow[]> {
    return this.prisma.userBook.findMany({
      where: {
        userId,
        ...shownBooks,
        ...(status ? { status } : {}),
        ...(after
          ? { OR: [{ addedAt: { lt: after.at } }, { addedAt: after.at, id: { lt: after.id } }] }
          : {}),
      },
      orderBy: [{ addedAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: librarySelect,
    });
  }

  async countByStatus(userId: string): Promise<Map<BookStatus, number>> {
    const groups = await this.prisma.userBook.groupBy({
      by: ['status'],
      where: { userId, ...shownBooks },
      _count: { _all: true },
    });
    return new Map(groups.map((group) => [group.status, group._count._all]));
  }

  /** PUBLIC reviews of shown books, newest first. */
  findReviews(userId: string, { after, limit }: ProfilePage): Promise<ProfileReviewRow[]> {
    return this.prisma.review.findMany({
      where: {
        userId,
        visibility: 'PUBLIC',
        userBook: shownBooks,
        ...(after
          ? { OR: [{ createdAt: { lt: after.at } }, { createdAt: after.at, id: { lt: after.id } }] }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: reviewSelect,
    });
  }

  /**
   * Highlights of shown books that resolve to PUBLIC, newest first. The filter repeats the chain of
   * `VisibilityResolver` (item, book, user default), because paging happens in the database. Every
   * note comes back: the service filters them.
   */
  findHighlights(
    userId: string,
    userDefault: Visibility,
    { after, limit }: ProfilePage,
  ): Promise<ProfileHighlightRow[]> {
    const publicBooks =
      userDefault === 'PUBLIC' ? (['PUBLIC', 'INHERIT'] as const) : (['PUBLIC'] as const);
    return this.prisma.annotation.findMany({
      where: {
        userId,
        type: 'HIGHLIGHT',
        userBook: shownBooks,
        AND: [
          {
            OR: [
              { visibility: 'PUBLIC' },
              {
                visibility: 'INHERIT',
                userBook: { annotationVisibility: { in: [...publicBooks] } },
              },
            ],
          },
          after
            ? {
                OR: [
                  { createdAt: { lt: after.at } },
                  { createdAt: after.at, id: { lt: after.id } },
                ],
              }
            : {},
        ],
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: highlightSelect,
    });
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
