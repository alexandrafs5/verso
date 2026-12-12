import { EventEmitter2 } from '@nestjs/event-emitter';
import { Inject, Injectable } from '@nestjs/common';
import type { BookStatus } from '@verso/shared';
import { v7 as uuidv7 } from 'uuid';
import { emitLibraryChanged } from '../../common/events/library-changed.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { isUniqueViolation } from '../../infra/prisma/unique-violation.js';
import type { AuthUser } from '../auth/index.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { ReadingService } from '../reading/reading.service.js';
import { ReviewsService } from '../reviews/reviews.service.js';
import { LibraryRepository } from './library.repository.js';
import { TagsRepository } from './tags.repository.js';
import { TagsService } from './tags.service.js';

/** The part of the user an import needs. */
export type ImportUser = Pick<AuthUser, 'id' | 'locale' | 'timeZone'>;

/** What an imported book gets (SPEC 55). The caller decides it; this service only writes it. */
export type ImportedBook = {
  /** Catalog ref of the work: `ol:...` or a local id. */
  workRef: string;
  editionRef?: string;
  status: BookStatus;
  /** READ only: finished readings, oldest first. */
  readings: ReadonlyArray<{ finishedOn: string | null }>;
  rating: number | null;
  review: string | null;
  tags: readonly string[];
};

export type ImportedBookResult =
  { outcome: 'ADDED'; userBookId: string; tagsTruncated: boolean } | { outcome: 'EXISTS' };

/** Default color of a tag created by an import (SPEC 55). The picker comes with M11.4. */
export const IMPORT_TAG_COLOR = 'SLATE' as const;

/**
 * Adds one book of a Goodreads import with its readings, rating, private review and tags. A book
 * the user already has (active or archived) is left alone. Used by `imports` only.
 */
@Injectable()
export class LibraryImportService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(LibraryRepository) private readonly repo: LibraryRepository,
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(ReadingService) private readonly readings: ReadingService,
    @Inject(ReviewsService) private readonly reviews: ReviewsService,
    @Inject(TagsService) private readonly tags: TagsService,
    @Inject(TagsRepository) private readonly tagRepo: TagsRepository,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
  ) {}

  async addImportedBook(user: ImportUser, book: ImportedBook): Promise<ImportedBookResult> {
    const target = await this.catalog.findWorkForLibrary(user.id, book.workRef);
    // Before saving anything, so a skipped book writes nothing.
    if (target.workId !== null && (await this.repo.findByWork(user.id, target.workId))) {
      return { outcome: 'EXISTS' };
    }
    const saved = await this.catalog.saveForLibrary(target, {
      editionRef: book.editionRef,
      locale: user.locale,
    });
    if (target.workId === null && (await this.repo.findByWork(user.id, saved.workId))) {
      return { outcome: 'EXISTS' };
    }

    const userBookId = uuidv7();
    const today = this.readings.today(user.timeZone);
    let tagsTruncated = false;
    try {
      await this.prisma.$transaction(async (tx) => {
        await this.repo.create(tx, {
          id: userBookId,
          userId: user.id,
          workId: saved.workId,
          editionId: saved.editionId,
          status: book.status,
        });
        if (book.status === 'READ') {
          await this.readings.addImportedFinished(tx, userBookId, book.readings);
        } else {
          await this.readings.addForBook(tx, { userBookId, status: book.status, today });
        }
        if (book.rating !== null) await this.repo.setRating(tx, user.id, userBookId, book.rating);
        if (book.review !== null) {
          await this.reviews.put(
            tx,
            { userBookId, userId: user.id, workId: saved.workId },
            { body: book.review, visibility: 'PRIVATE', containsSpoilers: null },
          );
        }
        if (book.tags.length > 0) {
          const { ids, truncated } = await this.tags.findOrCreateByNames(
            tx,
            user.id,
            book.tags,
            IMPORT_TAG_COLOR,
          );
          tagsTruncated = truncated;
          await this.tagRepo.setBookTags(tx, userBookId, ids);
        }
      });
    } catch (error) {
      // A concurrent add of the same book won: (userId, workId) is unique.
      if (isUniqueViolation(error)) return { outcome: 'EXISTS' };
      throw error;
    }
    await emitLibraryChanged(this.events, user.id);
    return { outcome: 'ADDED', userBookId, tagsTruncated };
  }
}
