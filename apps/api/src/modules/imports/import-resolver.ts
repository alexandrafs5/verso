import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  type CreateManualBookInput,
  ErrorCode,
  type ResolveImportItemBody,
  type ResolveImportItemResponse,
} from '@verso/shared';
import { ApiException } from '../../common/api-exception.js';
import { ManualBookService } from '../catalog/manual-book.service.js';
import { LibraryImportService, type ImportUser } from '../library/library-import.service.js';
import { localToday } from '../reading/domain/local-date.js';
import { UsersService } from '../users/users.service.js';
import type { GoodreadsRow } from './domain/goodreads-csv-parser.js';
import { ImportRowPlanner } from './domain/import-row-planner.js';
import { parseShelfMapping, toImportJobDto } from './imports.mappers.js';
import { ImportsRepository } from './imports.repository.js';

const UNKNOWN_AUTHOR = 'Unknown author';
/** A manual book is still created without an ISBN the catalog cannot take. */
const ISBN_ERRORS = new Set<string>([ErrorCode.INVALID_ISBN, ErrorCode.MANUAL_ISBN_TAKEN]);

/** Adds one `NEEDS_REVIEW` row to the library, as the user decides it (SPEC 56). */
@Injectable()
export class ImportResolver {
  private readonly planner = new ImportRowPlanner();

  constructor(
    @Inject(ImportsRepository) private readonly repo: ImportsRepository,
    @Inject(LibraryImportService) private readonly library: LibraryImportService,
    @Inject(ManualBookService) private readonly manualBooks: ManualBookService,
    @Inject(UsersService) private readonly users: UsersService,
  ) {}

  async resolve(
    userId: string,
    importJobId: string,
    itemId: string,
    body: ResolveImportItemBody,
  ): Promise<ResolveImportItemResponse> {
    const job = await this.repo.find(userId, importJobId);
    if (!job) throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.IMPORT_NOT_FOUND);
    if (job.status !== 'COMPLETED') {
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.IMPORT_NOT_FINISHED);
    }
    const item = await this.repo.findItem(importJobId, itemId);
    if (!item) throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.IMPORT_ITEM_NOT_FOUND);
    // The claim is atomic, so a second request for the same row adds nothing.
    if (!(await this.repo.claimReviewItem(importJobId, itemId))) {
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.IMPORT_ITEM_ALREADY_RESOLVED);
    }

    let result;
    try {
      const me = await this.users.getMe(userId);
      const user: ImportUser = {
        id: me.id,
        locale: me.settings.locale,
        timeZone: me.settings.timeZone,
      };
      const row = item.raw as GoodreadsRow;
      const plan = this.planner.plan(
        row,
        parseShelfMapping(job.shelfMapping),
        localToday(user.timeZone),
      );
      const target =
        body.action === 'PICK' ? { workRef: body.workRef } : await this.createManual(userId, row);
      result = await this.library.addImportedBook(user, {
        ...target,
        status: plan.status,
        readings: plan.readings,
        rating: plan.rating,
        review: plan.review,
        tags: plan.tags,
      });
      // Inside the try: a claimed row never stays out of the list with its counters unmoved.
      await this.repo.finishReviewItem(
        importJobId,
        itemId,
        result.outcome === 'ADDED' ? result.userBookId : null,
      );
    } catch (error) {
      await this.repo.releaseReviewItem(importJobId, itemId);
      throw error;
    }

    const updated = await this.repo.find(userId, importJobId);
    if (!updated) throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.IMPORT_NOT_FOUND);
    return {
      outcome: result.outcome === 'ADDED' ? 'ADDED' : 'ALREADY_IN_LIBRARY',
      job: toImportJobDto(updated, await this.repo.countItems(importJobId)),
    };
  }

  /** The row as a private manual book, pending review like any other (SPEC 50). */
  private async createManual(userId: string, row: GoodreadsRow) {
    const isbn = row.isbn13 ?? row.isbn10;
    const pages = row.pageCount;
    const input: CreateManualBookInput = {
      title: row.title.slice(0, 300),
      authors: [row.author.trim().slice(0, 200) || UNKNOWN_AUTHOR],
      ...(isbn ? { isbn } : {}),
      ...(pages !== null && pages >= 1 && pages <= 99999 ? { pageCount: pages } : {}),
    };
    try {
      return await this.manualBooks.createManualBook(userId, input);
    } catch (error) {
      if (!(error instanceof ApiException) || !ISBN_ERRORS.has(error.code)) throw error;
      return this.manualBooks.createManualBook(userId, { ...input, isbn: undefined });
    }
  }
}
