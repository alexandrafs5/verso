import { EventEmitter2 } from '@nestjs/event-emitter';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ErrorCode } from '@verso/shared';
import { ApiException } from '../../common/api-exception.js';
import { emitImportFinished } from '../../common/events/import-events.js';
import { CATALOG_PROVIDER, type CatalogProvider } from '../../infra/catalog/catalog-provider.js';
import { CatalogUnavailableError } from '../../infra/catalog/catalog-errors.js';
import { LibraryImportService, type ImportUser } from '../library/library-import.service.js';
import { localToday } from '../reading/domain/local-date.js';
import { UsersService } from '../users/users.service.js';
import { BookMatcher, searchQuery } from './domain/book-matcher.js';
import type { GoodreadsRow } from './domain/goodreads-csv-parser.js';
import { ImportRowPlanner } from './domain/import-row-planner.js';
import type { ShelfMapping } from './domain/shelf-mapper.js';
import { parseShelfMapping } from './imports.mappers.js';
import { ImportsRepository, type PendingItem, type RowResult } from './imports.repository.js';

export const IMPORT_GOODREADS_JOB = 'import.goodreads';
export const IMPORT_ROW_INTERVAL_MS = Symbol('IMPORT_ROW_INTERVAL_MS');
export const IMPORT_SLEEP = Symbol('IMPORT_SLEEP');
export type Sleep = (ms: number) => Promise<void>;

export const BATCH_SIZE = 20;
/** A running job with no heartbeat for this long is taken over. */
export const STALE_AFTER_MS = 5 * 60_000;
const PROVIDER_ATTEMPTS = 3;
const PROVIDER_RETRY_PAUSE_MS = 5_000;

type MatchedBook = { workRef: string; editionRef?: string };

const isUnavailable = (error: unknown): boolean =>
  error instanceof CatalogUnavailableError ||
  (error instanceof ApiException && error.code === ErrorCode.CATALOG_UNAVAILABLE);

const isNotFound = (error: unknown): boolean =>
  error instanceof ApiException && error.getStatus() === 404;

/**
 * Runs one Goodreads import (SPEC 55): claims the job, imports its `PENDING` rows one by one and
 * records each result, so a restart continues where it stopped.
 */
@Injectable()
export class ImportRunner {
  private readonly logger = new Logger(ImportRunner.name);
  private readonly matcher = new BookMatcher();
  private readonly planner = new ImportRowPlanner();

  constructor(
    @Inject(ImportsRepository) private readonly repo: ImportsRepository,
    @Inject(LibraryImportService) private readonly library: LibraryImportService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(CATALOG_PROVIDER) private readonly provider: CatalogProvider,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(IMPORT_ROW_INTERVAL_MS) private readonly rowIntervalMs: number,
    @Inject(IMPORT_SLEEP) private readonly sleep: Sleep,
  ) {}

  async run(importJobId: string): Promise<void> {
    const now = new Date();
    const job = await this.repo.claim(importJobId, now, new Date(now.getTime() - STALE_AFTER_MS));
    if (!job) return;

    const mapping = this.readMapping(job.shelfMapping);
    if (!mapping) {
      await this.repo.fail(job.id, 'MAPPING_MISSING', new Date());
      return;
    }
    const user = await this.loadUser(job.userId);
    if (!user) {
      await this.repo.fail(job.id, 'USER_NOT_FOUND', new Date());
      return;
    }

    for (;;) {
      const batch = await this.repo.nextPending(job.id, BATCH_SIZE);
      if (batch.length === 0) break;
      for (const item of batch) {
        const result = await this.importRow(user, mapping, item);
        await this.repo.recordRow(job.id, item.id, result, new Date());
        if (this.rowIntervalMs > 0) await this.sleep(this.rowIntervalMs);
      }
    }

    // Only the call that completes the job tells the user, so a retry never repeats it.
    if (await this.repo.complete(job.id, new Date())) {
      await emitImportFinished(this.events, { userId: job.userId, importJobId: job.id });
    }
  }

  private readMapping(stored: unknown): ShelfMapping | null {
    if (stored === null || stored === undefined) return null;
    try {
      return parseShelfMapping(stored);
    } catch {
      return null;
    }
  }

  private async loadUser(userId: string): Promise<ImportUser | null> {
    try {
      const me = await this.users.getMe(userId);
      return { id: me.id, locale: me.settings.locale, timeZone: me.settings.timeZone };
    } catch (error) {
      if (error instanceof NotFoundException) return null;
      throw error;
    }
  }

  private async importRow(
    user: ImportUser,
    mapping: ShelfMapping,
    item: PendingItem,
  ): Promise<RowResult> {
    const needsReview = (message: string): RowResult => ({
      status: 'NEEDS_REVIEW',
      userBookId: null,
      message,
    });
    try {
      const row = item.raw as GoodreadsRow;
      const today = localToday(user.timeZone);
      const plan = this.planner.plan(row, mapping, today);
      const match = await this.withRetries(() => this.match(row));
      if (!match) return needsReview('NO_MATCH');

      const result = await this.withRetries(() => this.add(user, match, plan));
      if (result.outcome === 'EXISTS') {
        return { status: 'SKIPPED', userBookId: null, message: 'ALREADY_IN_LIBRARY' };
      }
      return {
        status: 'IMPORTED',
        userBookId: result.userBookId,
        message: plan.notes[0] ?? (result.tagsTruncated ? 'TAGS_TRUNCATED' : null),
      };
    } catch (error) {
      if (isUnavailable(error)) return needsReview('PROVIDER_UNAVAILABLE');
      if (isNotFound(error)) return needsReview('NO_MATCH');
      this.logger.error(
        `Import row ${item.rowIndex} failed`,
        error instanceof Error ? error.stack : error,
      );
      return needsReview('IMPORT_ERROR');
    }
  }

  /** ISBN13, then ISBN10 (always accepted), then a strict title and author search. */
  private async match(row: GoodreadsRow): Promise<MatchedBook | null> {
    for (const isbn of [row.isbn13, row.isbn10]) {
      if (!isbn) continue;
      const edition = await this.provider.getEditionByIsbn(isbn);
      if (edition?.olWorkKey) {
        return { workRef: `ol:${edition.olWorkKey}`, editionRef: `ol:${edition.olEditionKey}` };
      }
    }
    const results = await this.provider.searchWorks(searchQuery(row), 1);
    const picked = this.matcher.pick(
      row,
      results.map((result) => ({
        olWorkKey: result.olWorkKey,
        title: result.title,
        authors: result.authors.map((author) => author.name),
      })),
    );
    return picked ? { workRef: `ol:${picked.olWorkKey}` } : null;
  }

  private async add(
    user: ImportUser,
    match: MatchedBook,
    plan: ReturnType<ImportRowPlanner['plan']>,
  ) {
    const book = {
      status: plan.status,
      readings: plan.readings,
      rating: plan.rating,
      review: plan.review,
      tags: plan.tags,
    };
    try {
      return await this.library.addImportedBook(user, { ...book, ...match });
    } catch (error) {
      // The edition found by ISBN is not among the editions the catalog lists: take the default.
      if (match.editionRef && error instanceof ApiException && error.getStatus() === 422) {
        return this.library.addImportedBook(user, { ...book, workRef: match.workRef });
      }
      throw error;
    }
  }

  /** Tries a provider call 3 times, 5 s apart, while Open Library is unavailable. */
  private async withRetries<T>(call: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await call();
      } catch (error) {
        if (!isUnavailable(error) || attempt >= PROVIDER_ATTEMPTS) throw error;
        await this.sleep(PROVIDER_RETRY_PAUSE_MS);
      }
    }
  }
}
