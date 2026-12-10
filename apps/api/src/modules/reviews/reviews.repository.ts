import { Inject, Injectable } from '@nestjs/common';
import type { Visibility } from '@verso/shared';
import { v7 as uuidv7 } from 'uuid';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { PrismaTransaction } from '../../infra/prisma/transaction.js';

export type ReviewData = {
  body: string;
  visibility: Visibility;
  containsSpoilers: boolean | null;
};

/** Prisma only. */
@Injectable()
export class ReviewsRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  findByBook(userBookId: string) {
    return this.prisma.review.findUnique({ where: { userBookId } });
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
