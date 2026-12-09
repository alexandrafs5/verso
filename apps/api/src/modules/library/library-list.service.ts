import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  BOOK_STATUSES,
  ErrorCode,
  type LibraryCounts,
  type LibraryItem,
  type LibraryQuery,
  type LibraryResponse,
} from '@verso/shared';
import { ApiException } from '../../common/api-exception.js';
import type { AuthUser } from '../auth/index.js';
import { editionRefOf } from './domain/edition-ref.js';
import { decodeLibraryCursor, encodeLibraryCursor } from './domain/library-cursor.js';
import { libraryProgress } from './domain/library-progress.js';
import { readingSummary } from './domain/reading-summary.js';
import { type LibraryBookRow, LibraryListRepository } from './library-list.repository.js';

const invalidCursor = () => new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.INVALID_CURSOR);

function toItem(row: LibraryBookRow, user: AuthUser): LibraryItem {
  const { readCount, finishedOn } = readingSummary(row.readings);
  return {
    userBookId: row.id,
    status: row.status,
    readCount,
    editionRef: editionRefOf(row.edition),
    workRef: row.work.id,
    title: row.work.title,
    authors: row.work.authors.map(({ author }) => author.name),
    // Only the saved edition's: without one the web draws the generated cover.
    coverUrl: row.edition.coverUrl,
    rating: row.rating,
    hiddenFromProfile: row.hiddenFromProfile,
    addedAt: row.addedAt.toISOString(),
    finishedOn,
    progress: libraryProgress({
      status: row.status,
      reading: row.readings.find((reading) => reading.state === 'IN_PROGRESS') ?? null,
      pageCount: row.edition.pageCount,
      bookStyle: row.progressStyle,
      userStyle: user.progressStyle,
    }),
    tags: row.tags.map(({ tag }) => tag),
  };
}

/** The library list of the session user (SPEC 22). It never takes a user id from the client. */
@Injectable()
export class LibraryListService {
  constructor(@Inject(LibraryListRepository) private readonly repo: LibraryListRepository) {}

  async list(user: AuthUser, query: LibraryQuery): Promise<LibraryResponse> {
    const offset = query.cursor === undefined ? 0 : decodeLibraryCursor(query.cursor);
    if (offset === null) throw invalidCursor();

    const { status, tags: tagIds, sort, limit } = query;
    const [ids, byStatus, total, tags] = await Promise.all([
      // One more than the page, to know whether another page follows.
      this.repo.pageIds(user.id, { status, tagIds, sort, offset, limit: limit + 1 }),
      this.repo.countByStatus(user.id, tagIds),
      this.repo.countAll(user.id),
      this.repo.findTags(user.id),
    ]);
    const rows = await this.repo.findByIds(user.id, ids.slice(0, limit));

    const counts: LibraryCounts = { ALL: 0, READING: 0, READ: 0, WANT_TO_READ: 0, ABANDONED: 0 };
    for (const value of BOOK_STATUSES) {
      counts[value] = byStatus.get(value) ?? 0;
      counts.ALL += counts[value];
    }

    return {
      items: rows.map((row) => toItem(row, user)),
      nextCursor: ids.length > limit ? encodeLibraryCursor(offset + limit) : null,
      counts,
      total,
      tags,
    };
  }
}
