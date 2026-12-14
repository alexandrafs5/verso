import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  type ArchivedItem,
  type ArchivedQuery,
  type ArchivedResponse,
  type HiddenItem,
  type HiddenQuery,
  type HiddenResponse,
  BOOK_STATUSES,
  ErrorCode,
  type LibraryCounts,
  type LibraryDetail,
  type LibraryItem,
  type LibraryQuery,
  type LibraryResponse,
} from '@verso/shared';
import { ApiException } from '../../common/api-exception.js';
import type { AuthUser } from '../auth/index.js';
import { decodeArchivedCursor, encodeArchivedCursor } from './domain/archived-cursor.js';
import { decodeHiddenCursor, encodeHiddenCursor } from './domain/hidden-cursor.js';
import { authorRefOf } from './domain/author-ref.js';
import { bookPermissions } from './domain/book-permissions.js';
import { editionRefOf } from './domain/edition-ref.js';
import { decodeLibraryCursor, encodeLibraryCursor } from './domain/library-cursor.js';
import { libraryProgress } from './domain/library-progress.js';
import { readingSummary } from './domain/reading-summary.js';
import {
  type ArchivedBookRow,
  type HiddenBookRow,
  type LibraryBookRow,
  type LibraryDetailRow,
  LibraryListRepository,
} from './library-list.repository.js';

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

function toDetail(row: LibraryDetailRow, user: AuthUser): LibraryDetail {
  const { readCount } = readingSummary(row.readings);
  return {
    userBookId: row.id,
    status: row.status,
    readCount,
    editionRef: editionRefOf(row.edition),
    workRef: row.work.id,
    title: row.work.title,
    authors: row.work.authors.map(({ author }) => ({
      ref: authorRefOf(author),
      name: author.name,
    })),
    rating: row.rating,
    hiddenFromProfile: row.hiddenFromProfile,
    annotationVisibility: row.annotationVisibility,
    ...bookPermissions(row.readings),
    edition: {
      ref: editionRefOf(row.edition),
      language: row.edition.language,
      publisher: row.edition.publisher,
      year: row.edition.publishYear,
      pageCount: row.edition.pageCount,
      coverUrl: row.edition.coverUrl,
    },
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

function toArchivedItem(row: ArchivedBookRow & { archivedAt: Date }): ArchivedItem {
  return {
    userBookId: row.id,
    workRef: row.work.id,
    title: row.work.title,
    authors: row.work.authors.map(({ author }) => author.name),
    coverUrl: row.edition.coverUrl,
    archivedAt: row.archivedAt.toISOString(),
  };
}

function toHiddenItem(row: HiddenBookRow): HiddenItem {
  return {
    userBookId: row.id,
    workRef: row.work.id,
    title: row.work.title,
    authors: row.work.authors.map(({ author }) => author.name),
    coverUrl: row.edition.coverUrl,
  };
}

/** The library list of the session user (SPEC 22). It never takes a user id from the client. */
@Injectable()
export class LibraryListService {
  constructor(@Inject(LibraryListRepository) private readonly repo: LibraryListRepository) {}

  /** The archived books of the session user (SPEC 24). */
  async listArchived(user: AuthUser, query: ArchivedQuery): Promise<ArchivedResponse> {
    const after = query.cursor === undefined ? null : decodeArchivedCursor(query.cursor);
    if (query.cursor !== undefined && after === null) throw invalidCursor();

    // One more than the page, to know whether another page follows.
    const found = await this.repo.findArchived(user.id, { after, limit: query.limit + 1 });
    // The query only returns archived books; this narrows the type.
    const rows = found.flatMap((row) =>
      row.archivedAt ? [{ ...row, archivedAt: row.archivedAt }] : [],
    );
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      items: page.map(toArchivedItem),
      nextCursor:
        rows.length > query.limit && last
          ? encodeArchivedCursor({ archivedAt: last.archivedAt, id: last.id })
          : null,
    };
  }

  /** The books the session user hid from the profile (SPEC 44). */
  async listHidden(user: AuthUser, query: HiddenQuery): Promise<HiddenResponse> {
    const after = query.cursor === undefined ? null : decodeHiddenCursor(query.cursor);
    if (query.cursor !== undefined && after === null) throw invalidCursor();

    // One more than the page, to know whether another page follows.
    const rows = await this.repo.findHidden(user.id, { after, limit: query.limit + 1 });
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      items: page.map(toHiddenItem),
      nextCursor:
        rows.length > query.limit && last
          ? encodeHiddenCursor({ addedAt: last.addedAt, id: last.id })
          : null,
    };
  }

  /** One book of the session user (SPEC 28). 404 for a missing, foreign or archived one. */
  async detail(user: AuthUser, userBookId: string): Promise<LibraryDetail> {
    const row = await this.repo.findOne(user.id, userBookId);
    if (!row) throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
    return toDetail(row, user);
  }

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
