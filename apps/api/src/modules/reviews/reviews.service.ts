import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ErrorCode, type PutReviewBody, type Review, type ReviewResponse } from '@verso/shared';
import { ApiException } from '../../common/api-exception.js';
import type { PrismaTransaction } from '../../infra/prisma/transaction.js';
import { ReviewsRepository } from './reviews.repository.js';

type Row = NonNullable<Awaited<ReturnType<ReviewsRepository['findByBook']>>>;

const view = (row: Row): Review => ({
  body: row.body,
  visibility: row.visibility,
  containsSpoilers: row.containsSpoilers,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

/**
 * The one review of a library book (SPEC 34). It does not check who owns the book: the caller does,
 * and holds the `UserBook` row lock for every write.
 */
@Injectable()
export class ReviewsService {
  constructor(@Inject(ReviewsRepository) private readonly repo: ReviewsRepository) {}

  async find(userBookId: string): Promise<ReviewResponse> {
    const row = await this.repo.findByBook(userBookId);
    return { review: row && view(row) };
  }

  async exists(tx: PrismaTransaction, userBookId: string): Promise<boolean> {
    return this.repo.exists(tx, userBookId);
  }

  async put(
    tx: PrismaTransaction,
    book: { userBookId: string; userId: string; workId: string },
    body: PutReviewBody,
  ): Promise<ReviewResponse> {
    return { review: view(await this.repo.upsert(tx, book, body)) };
  }

  /** 404 when the book has no review. */
  async remove(tx: PrismaTransaction, userBookId: string): Promise<void> {
    if ((await this.repo.deleteByBook(tx, userBookId)) === 0) {
      throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
    }
  }
}
