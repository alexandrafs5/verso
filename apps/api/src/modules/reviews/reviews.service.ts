import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  ErrorCode,
  type PutReviewBody,
  type Review,
  type ReviewResponse,
  type WorkReview,
  type WorkReviewsQuery,
  type WorkReviewsResponse,
} from '@verso/shared';
import { ApiException } from '../../common/api-exception.js';
import type { PrismaTransaction } from '../../infra/prisma/transaction.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { decodeProfileCursor, encodeProfileCursor, ProfileAccessPolicy } from '../social/index.js';
import { ReviewsRepository, type WorkReviewRow } from './reviews.repository.js';

type Row = NonNullable<Awaited<ReturnType<ReviewsRepository['findByBook']>>>;

const view = (row: Row): Review => ({
  body: row.body,
  visibility: row.visibility,
  containsSpoilers: row.containsSpoilers,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

/** A public review always answers the spoiler question; if one did not, hide its text. */
export function toWorkReview(row: WorkReviewRow): WorkReview | null {
  // Defensive: the query already leaves these out.
  if (row.user.username === null) return null;
  return {
    id: row.id,
    author: { username: row.user.username, name: row.user.name, image: row.user.image },
    rating: row.userBook.rating,
    body: row.body,
    containsSpoilers: row.containsSpoilers ?? true,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * The one review of a library book (SPEC 34). It does not check who owns the book: the caller does,
 * and holds the `UserBook` row lock for every write.
 */
@Injectable()
export class ReviewsService {
  constructor(
    @Inject(ReviewsRepository) private readonly repo: ReviewsRepository,
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(ProfileAccessPolicy) private readonly policy: ProfileAccessPolicy,
  ) {}

  /** The user's reviews by userBook id, for the export (SPEC 57). */
  async forExport(userId: string): Promise<Map<string, Review>> {
    const rows = await this.repo.listForExport(userId);
    return new Map(rows.map((row) => [row.userBookId, view(row)]));
  }

  /**
   * The public reviews on a work page (SPEC 45). A work that is not saved has none: the answer is
   * an empty page and nothing is persisted.
   */
  async listForWork(
    userId: string,
    ref: string,
    { cursor, limit }: WorkReviewsQuery,
  ): Promise<WorkReviewsResponse> {
    const after = cursor === undefined ? null : decodeProfileCursor(cursor);
    if (cursor !== undefined && !after) {
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.INVALID_CURSOR);
    }
    const target = await this.catalog.findWorkForLibrary(userId, ref);
    if (target.workId === null) return { items: [], nextCursor: null };

    const rows = await this.repo.findPublicForWork(target.workId, { after, limit: limit + 1 });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    const items = page
      .filter((row) =>
        this.policy.canShowOnWorkPage(
          { visibility: 'PUBLIC', hiddenFromProfile: row.userBook.hiddenFromProfile },
          row.user,
        ),
      )
      .flatMap((row) => toWorkReview(row) ?? []);
    return {
      items,
      nextCursor:
        rows.length > limit && last
          ? encodeProfileCursor({ at: last.createdAt, id: last.id })
          : null,
    };
  }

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
