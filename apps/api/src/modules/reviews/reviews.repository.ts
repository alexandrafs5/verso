import { Inject, Injectable } from '@nestjs/common';
import type { Visibility } from '@verso/shared';
import { v7 as uuidv7 } from 'uuid';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { PrismaTransaction } from '../../infra/prisma/transaction.js';

export type ReviewData = {
  body: string;
  visibility: Visibility;
  containsSpoilers: boolean | null;
};

const workReviewSelect = {
  id: true,
  body: true,
  containsSpoilers: true,
  createdAt: true,
  updatedAt: true,
  user: { select: { id: true, username: true, name: true, image: true, profileVisibility: true } },
  userBook: { select: { rating: true, hiddenFromProfile: true } },
} satisfies Prisma.ReviewSelect;

export type WorkReviewRow = Prisma.ReviewGetPayload<{ select: typeof workReviewSelect }>;

/** A page after the given item, newest first. */
export type WorkReviewPage = { after: { at: Date; id: string } | null; limit: number };

/**
 * Prisma only. `findPublicForWork` is the fourth recorded read exception (SPEC 45): it reads
 * `User` and `UserBook` beside `Review`, because the filter and the page run in one query.
 */
@Injectable()
export class ReviewsRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** Every review of the user, for the export (SPEC 57). */
  listForExport(userId: string) {
    return this.prisma.review.findMany({ where: { userId } });
  }

  findByBook(userBookId: string) {
    return this.prisma.review.findUnique({ where: { userBookId } });
  }

  /**
   * PUBLIC reviews of one work whose book is neither hidden nor archived and whose author has a
   * PUBLIC profile and a username, newest first. The service re-checks each row with the policy.
   */
  findPublicForWork(workId: string, { after, limit }: WorkReviewPage): Promise<WorkReviewRow[]> {
    return this.prisma.review.findMany({
      where: {
        workId,
        visibility: 'PUBLIC',
        userBook: { hiddenFromProfile: false, archivedAt: null },
        user: { profileVisibility: 'PUBLIC', username: { not: null } },
        ...(after
          ? { OR: [{ createdAt: { lt: after.at } }, { createdAt: after.at, id: { lt: after.id } }] }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: workReviewSelect,
    });
  }

  upsert(
    tx: PrismaTransaction,
    book: { userBookId: string; userId: string; workId: string },
    data: ReviewData,
  ) {
    return tx.review.upsert({
      where: { userBookId: book.userBookId },
      create: { id: uuidv7(), ...book, ...data },
      update: data,
    });
  }

  /** How many were removed: 0 or 1. */
  async deleteByBook(tx: PrismaTransaction, userBookId: string): Promise<number> {
    const { count } = await tx.review.deleteMany({ where: { userBookId } });
    return count;
  }

  async exists(tx: PrismaTransaction, userBookId: string): Promise<boolean> {
    return (await tx.review.count({ where: { userBookId } })) > 0;
  }
}
