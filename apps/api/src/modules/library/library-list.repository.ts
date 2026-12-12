import { Inject, Injectable } from '@nestjs/common';
import type { BookStatus, LibrarySort } from '@verso/shared';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { Prisma } from '../../generated/prisma/client.js';

/** Without a value, a filter lets every book through. `tagIds` matches any of them. */
export type LibraryFilter = { status?: BookStatus; tagIds?: string[] };

export type LibraryPage = LibraryFilter & { sort: LibrarySort; offset: number; limit: number };

const bookSelect = {
  id: true,
  status: true,
  rating: true,
  hiddenFromProfile: true,
  progressStyle: true,
  addedAt: true,
  edition: { select: { id: true, olEditionKey: true, coverUrl: true, pageCount: true } },
  work: {
    select: {
      id: true,
      title: true,
      authors: {
        orderBy: [{ position: 'asc' }, { authorId: 'asc' }],
        select: { author: { select: { name: true } } },
      },
    },
  },
  readings: { select: { state: true, percentBp: true, currentPage: true, finishedOn: true } },
  tags: {
    orderBy: { tag: { name: 'asc' } },
    select: { tag: { select: { id: true, name: true, color: true } } },
  },
} satisfies Prisma.UserBookSelect;

const detailSelect = {
  ...bookSelect,
  annotationVisibility: true,
  edition: {
    select: {
      id: true,
      olEditionKey: true,
      coverUrl: true,
      pageCount: true,
      language: true,
      publisher: true,
      publishYear: true,
    },
  },
  work: {
    select: {
      id: true,
      title: true,
      authors: {
        orderBy: [{ position: 'asc' }, { authorId: 'asc' }],
        select: { author: { select: { id: true, name: true, olAuthorKey: true } } },
      },
    },
  },
} satisfies Prisma.UserBookSelect;

export type LibraryDetailRow = Prisma.UserBookGetPayload<{ select: typeof detailSelect }>;

const archivedSelect = {
  id: true,
  archivedAt: true,
  edition: { select: { coverUrl: true } },
  work: bookSelect.work,
} satisfies Prisma.UserBookSelect;

const hiddenSelect = {
  id: true,
  addedAt: true,
  edition: { select: { coverUrl: true } },
  work: bookSelect.work,
} satisfies Prisma.UserBookSelect;

export type HiddenBookRow = Prisma.UserBookGetPayload<{ select: typeof hiddenSelect }>;

export type ArchivedBookRow = Prisma.UserBookGetPayload<{ select: typeof archivedSelect }>;

const tagSelect = { id: true, name: true, color: true } satisfies Prisma.TagSelect;

export type LibraryTagRow = Prisma.TagGetPayload<{ select: typeof tagSelect }>;

const homeReadingSelect = {
  ...bookSelect,
  readings: {
    select: {
      number: true,
      state: true,
      percentBp: true,
      currentPage: true,
      finishedOn: true,
      updatedAt: true,
    },
  },
} satisfies Prisma.UserBookSelect;

export type HomeReadingRow = Prisma.UserBookGetPayload<{ select: typeof homeReadingSelect }>;

const homeWantSelect = {
  id: true,
  edition: { select: { coverUrl: true } },
  work: bookSelect.work,
} satisfies Prisma.UserBookSelect;

export type HomeWantRow = Prisma.UserBookGetPayload<{ select: typeof homeWantSelect }>;

export type LibraryBookRow = Prisma.UserBookGetPayload<{ select: typeof bookSelect }>;

// Ignores case and accents when it orders text.
const TEXT_ORDER = Prisma.raw('COLLATE "und-x-icu"');

// The name of the first author, and its last word as a stand-in for the surname.
const FIRST_AUTHOR = Prisma.sql`(
  SELECT a."name" FROM "WorkAuthor" wa
  JOIN "Author" a ON a."id" = wa."authorId"
  WHERE wa."workId" = w."id"
  ORDER BY wa."position", wa."authorId"
  LIMIT 1
)`;
const LAST_WORD = Prisma.sql`regexp_replace(btrim(${FIRST_AUTHOR}), '^.*[[:space:]]', '')`;

// Progress counts only for books being read; a book has at most one open reading.
const OPEN_PERCENT = Prisma.sql`(
  SELECT r."percentBp" FROM "Reading" r
  WHERE r."userBookId" = ub."id" AND r."state" = 'IN_PROGRESS' AND ub."status" = 'READING'
)`;

const LAST_FINISH = Prisma.sql`(
  SELECT max(r."finishedOn") FROM "Reading" r
  WHERE r."userBookId" = ub."id" AND r."state" = 'FINISHED'
)`;

/** What each sort puts before the shared tie-breakers. `added` is the tie-breaker itself. */
const ORDER_BY: Record<LibrarySort, Prisma.Sql> = {
  added: Prisma.empty,
  title: Prisma.sql`w."title" ${TEXT_ORDER} ASC,`,
  author: Prisma.sql`${LAST_WORD} ${TEXT_ORDER} ASC NULLS LAST,
    ${FIRST_AUTHOR} ${TEXT_ORDER} ASC NULLS LAST,
    w."title" ${TEXT_ORDER} ASC,`,
  rating: Prisma.sql`ub."rating" DESC NULLS LAST,`,
  progress: Prisma.sql`${OPEN_PERCENT} DESC NULLS LAST,`,
  finished: Prisma.sql`${LAST_FINISH} DESC NULLS LAST,`,
};

/**
 * The read side of the library list (SPEC 22) and of the archived list (SPEC 24). It reads catalog
 * and reading tables directly, because filtering, sorting and paging happen in the database
 * (ARCHITECTURE §7). It never writes, and every query is scoped to one user. Only
 * `findArchived` returns archived books and `findHidden` the active ones hidden from the profile (SPEC 44); every other query leaves archived books out.
 */
@Injectable()
export class LibraryListRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** The ids of one page, in order. Prisma cannot express every sort, so the query is raw SQL. */
  async pageIds(userId: string, page: LibraryPage): Promise<string[]> {
    const status = page.status
      ? Prisma.sql`AND ub."status" = ${page.status}::"BookStatus"`
      : Prisma.empty;
    // The owner check keeps another user's tag id from matching anything.
    const tags = page.tagIds
      ? Prisma.sql`AND EXISTS (
          SELECT 1 FROM "UserBookTag" ubt
          JOIN "Tag" t ON t."id" = ubt."tagId"
          WHERE ubt."userBookId" = ub."id" AND t."userId" = ${userId}
            AND ubt."tagId" IN (${Prisma.join(page.tagIds)})
        )`
      : Prisma.empty;
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT ub."id"
      FROM "UserBook" ub
      JOIN "Work" w ON w."id" = ub."workId"
      WHERE ub."userId" = ${userId} AND ub."archivedAt" IS NULL ${status} ${tags}
      ORDER BY ${ORDER_BY[page.sort]} ub."addedAt" DESC, ub."id" DESC
      LIMIT ${page.limit} OFFSET ${page.offset}`;
    return rows.map((row) => row.id);
  }

  /** The books with these ids, in the order of the ids. */
  async findByIds(userId: string, ids: string[]): Promise<LibraryBookRow[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.userBook.findMany({
      where: { userId, archivedAt: null, id: { in: ids } },
      select: bookSelect,
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  }

  /** Books per status among the ones the tag filter lets through. */
  async countByStatus(userId: string, tagIds?: string[]): Promise<Map<BookStatus, number>> {
    const tagged: Prisma.UserBookWhereInput = tagIds
      ? { tags: { some: { tagId: { in: tagIds }, tag: { userId } } } }
      : {};
    const groups = await this.prisma.userBook.groupBy({
      by: ['status'],
      where: { userId, archivedAt: null, ...tagged },
      _count: { _all: true },
    });
    return new Map(groups.map((group) => [group.status, group._count._all]));
  }

  /** One active book of the user for S8 (SPEC 28), or null for a missing, foreign or archived one. */
  findOne(userId: string, id: string): Promise<LibraryDetailRow | null> {
    return this.prisma.userBook.findFirst({
      where: { id, userId, archivedAt: null },
      select: detailSelect,
    });
  }

  /** Archived books, newest first, after the given one. */
  findArchived(
    userId: string,
    page: { after: { archivedAt: Date; id: string } | null; limit: number },
  ): Promise<ArchivedBookRow[]> {
    const { after } = page;
    return this.prisma.userBook.findMany({
      where: {
        userId,
        archivedAt: { not: null },
        ...(after
          ? {
              OR: [
                { archivedAt: { lt: after.archivedAt } },
                { archivedAt: after.archivedAt, id: { lt: after.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ archivedAt: 'desc' }, { id: 'desc' }],
      take: page.limit,
      select: archivedSelect,
    });
  }

  /** The active books the user hid from the profile (SPEC 44), newest added first. */
  findHidden(
    userId: string,
    page: { after: { addedAt: Date; id: string } | null; limit: number },
  ): Promise<HiddenBookRow[]> {
    const { after } = page;
    return this.prisma.userBook.findMany({
      where: {
        userId,
        hiddenFromProfile: true,
        archivedAt: null,
        ...(after
          ? {
              OR: [
                { addedAt: { lt: after.addedAt } },
                { addedAt: after.addedAt, id: { lt: after.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ addedAt: 'desc' }, { id: 'desc' }],
      take: page.limit,
      select: hiddenSelect,
    });
  }

  /** Every tag of the user, by name, also the ones on no book. */
  findTags(userId: string): Promise<LibraryTagRow[]> {
    return this.prisma.tag.findMany({
      where: { userId },
      orderBy: { name: 'asc' },
      select: tagSelect,
    });
  }

  /** Every active book being read, for Home (SPEC 29). The caller sorts by activity. */
  findReadingForHome(userId: string): Promise<HomeReadingRow[]> {
    return this.prisma.userBook.findMany({
      where: { userId, archivedAt: null, status: 'READING' },
      select: homeReadingSelect,
    });
  }

  /** The newest active Want to read books, for Home (SPEC 29). */
  findWantToRead(userId: string, limit: number): Promise<HomeWantRow[]> {
    return this.prisma.userBook.findMany({
      where: { userId, archivedAt: null, status: 'WANT_TO_READ' },
      orderBy: [{ addedAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: homeWantSelect,
    });
  }

  /** The ids of the archived books, to leave their highlights out of Home (SPEC 35). */
  async findArchivedIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.userBook.findMany({
      where: { userId, archivedAt: { not: null } },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  /** The work title of each of these active books, by id. */
  async findTitles(userId: string, ids: string[]): Promise<Map<string, string>> {
    const rows = await this.prisma.userBook.findMany({
      where: { userId, archivedAt: null, id: { in: ids } },
      select: { id: true, work: { select: { title: true } } },
    });
    return new Map(rows.map((row) => [row.id, row.work.title]));
  }

  /** The page count of the edition of each of these books, archived ones included, by id. */
  async findPageCounts(userId: string, ids: string[]): Promise<Map<string, number | null>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.userBook.findMany({
      where: { userId, id: { in: ids } },
      select: { id: true, edition: { select: { pageCount: true } } },
    });
    return new Map(rows.map((row) => [row.id, row.edition.pageCount]));
  }

  countAll(userId: string): Promise<number> {
    return this.prisma.userBook.count({ where: { userId, archivedAt: null } });
  }
}
