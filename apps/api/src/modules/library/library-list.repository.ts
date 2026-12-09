import { Inject, Injectable } from '@nestjs/common';
import type { BookStatus, LibrarySort } from '@verso/shared';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { Prisma } from '../../generated/prisma/client.js';

export type LibraryFilter = { status?: BookStatus };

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
      // The oldest saved edition with a cover: the fallback when the saved one has none.
      editions: {
        where: { coverUrl: { not: null } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: 1,
        select: { coverUrl: true },
      },
    },
  },
  readings: { select: { state: true, percentBp: true, currentPage: true, finishedOn: true } },
} satisfies Prisma.UserBookSelect;

export type LibraryBookRow = Prisma.UserBookGetPayload<{ select: typeof bookSelect }>;

// Ignores case and accents when it orders text.
const TEXT_ORDER = Prisma.raw('COLLATE "und-x-icu"');

const ORDER_BY: Partial<Record<LibrarySort, Prisma.Sql>> = {
  title: Prisma.sql`w."title" ${TEXT_ORDER} ASC,`,
};

/**
 * The read side of the library list (SPEC 22). It reads catalog and reading tables directly,
 * because filtering, sorting and paging happen in the database (ARCHITECTURE §7). It never writes,
 * and every query is scoped to one user and leaves archived books out.
 */
@Injectable()
export class LibraryListRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** The ids of one page, in order. Prisma cannot express every sort, so the query is raw SQL. */
  async pageIds(userId: string, page: LibraryPage): Promise<string[]> {
    const status = page.status
      ? Prisma.sql`AND ub."status" = ${page.status}::"BookStatus"`
      : Prisma.empty;
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT ub."id"
      FROM "UserBook" ub
      JOIN "Work" w ON w."id" = ub."workId"
      WHERE ub."userId" = ${userId} AND ub."archivedAt" IS NULL ${status}
      ORDER BY ${ORDER_BY[page.sort] ?? Prisma.empty} ub."addedAt" DESC, ub."id" DESC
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

  async countByStatus(userId: string): Promise<Map<BookStatus, number>> {
    const groups = await this.prisma.userBook.groupBy({
      by: ['status'],
      where: { userId, archivedAt: null },
      _count: { _all: true },
    });
    return new Map(groups.map((group) => [group.status, group._count._all]));
  }

  countAll(userId: string): Promise<number> {
    return this.prisma.userBook.count({ where: { userId, archivedAt: null } });
  }
}
