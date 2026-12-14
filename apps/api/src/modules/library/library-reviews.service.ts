import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ErrorCode, type PutReviewBody, type ReviewResponse } from '@verso/shared';
import { ApiException } from '../../common/api-exception.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { PrismaTransaction } from '../../infra/prisma/transaction.js';
import type { AuthUser } from '../auth/index.js';
import { ReadingService } from '../reading/reading.service.js';
import { ReviewsService } from '../reviews/reviews.service.js';
import { bookPermissions } from './domain/book-permissions.js';
import { LibraryRepository } from './library.repository.js';

const notFound = () => new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);

/**
 * The review of one of the session user's books (SPEC 34). As with annotations, it lives here
 * because it owns the `UserBook` row lock. 404 for a missing, foreign or archived book.
 */
@Injectable()
export class LibraryReviewsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(LibraryRepository) private readonly repo: LibraryRepository,
    @Inject(ReviewsService) private readonly reviews: ReviewsService,
    @Inject(ReadingService) private readonly readings: ReadingService,
  ) {}

  async find(user: AuthUser, userBookId: string): Promise<ReviewResponse> {
    if ((await this.repo.findActiveWorkId(user.id, userBookId)) === null) throw notFound();
    return this.reviews.find(userBookId);
  }

  put(user: AuthUser, userBookId: string, body: PutReviewBody): Promise<ReviewResponse> {
    return this.locked(user, userBookId, async (tx, workId) => {
      // A new review needs a finished or abandoned read; an existing one stays editable.
      if (!(await this.reviews.exists(tx, userBookId))) {
        const readings = await this.readings.readingsInTransaction(tx, userBookId);
        if (!bookPermissions(readings).canReview) {
          throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, ErrorCode.REVIEW_NOT_ALLOWED);
        }
      }
      return this.reviews.put(tx, { userBookId, userId: user.id, workId }, body);
    });
  }

  async remove(user: AuthUser, userBookId: string): Promise<void> {
    await this.locked(user, userBookId, (tx) => this.reviews.remove(tx, userBookId));
  }

  /** Runs `work` in a transaction that holds the book row. */
  private locked<T>(
    user: AuthUser,
    userBookId: string,
    work: (tx: PrismaTransaction, workId: string) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      const book = await this.repo.lockActive(tx, user.id, userBookId);
      if (!book) throw notFound();
      return work(tx, book.workId);
    });
  }
}
