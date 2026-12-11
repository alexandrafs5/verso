import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { SessionPagesInput } from '../reading/domain/session-pages.js';
import type { FinishedReading, WorkAuthorRow, WorkGenreRow } from './domain/stats-rankings.js';
import type { Range } from './domain/stats-timeline.js';

export type StatsSessionRow = SessionPagesInput & {
  date: string;
  editionPageCount: number | null;
};

const between = (column: Prisma.Sql, range: Range): Prisma.Sql =>
  range
    ? Prisma.sql`AND ${column} BETWEEN ${range.from}::date AND ${range.to}::date`
    : Prisma.empty;

/**
 * Read only (SPEC 36). The second recorded exception to module boundaries: it reads the reading,
 * library and catalog tables to aggregate stats. Every query is filtered by the session user id.
 */
@Injectable()
export class StatsRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** The sessions in range (all of them without one), archived books included. */
  sessions(userId: string, range: Range): Promise<StatsSessionRow[]> {
    return this.prisma.$queryRaw<StatsSessionRow[]>`
      SELECT to_char(s."localDate", 'YYYY-MM-DD') AS "date", s."pagesRead", s."fromPercentBp",
        s."toPercentBp", e."pageCount" AS "editionPageCount"
      FROM "ReadingSession" s
      JOIN "Reading" r ON r."id" = s."readingId"
      JOIN "UserBook" ub ON ub."id" = r."userBookId"
      JOIN "Edition" e ON e."id" = ub."editionId"
      WHERE s."userId" = ${userId} ${between(Prisma.sql`s."localDate"`, range)}`;
  }

  /** FINISHED readings dated in range; without a range, undated ones too. */
  finishedReadings(userId: string, range: Range): Promise<FinishedReading[]> {
    return this.prisma.$queryRaw<FinishedReading[]>`
      SELECT ub."id" AS "userBookId", w."id" AS "workId", w."title", e."coverUrl", e."pageCount",
        ub."rating", ub."archivedAt" IS NOT NULL AS "archived",
        to_char(r."startedOn", 'YYYY-MM-DD') AS "startedOn",
        to_char(r."finishedOn", 'YYYY-MM-DD') AS "finishedOn"
      FROM "Reading" r
      JOIN "UserBook" ub ON ub."id" = r."userBookId"
      JOIN "Work" w ON w."id" = ub."workId"
      JOIN "Edition" e ON e."id" = ub."editionId"
      WHERE ub."userId" = ${userId} AND r."state" = 'FINISHED'
        ${between(Prisma.sql`r."finishedOn"`, range)}`;
  }

  async unknownDateCount(userId: string): Promise<number> {
    const [row] = await this.prisma.$queryRaw<{ count: number }[]>`
      SELECT count(*)::int AS "count"
      FROM "Reading" r
      JOIN "UserBook" ub ON ub."id" = r."userBookId"
      WHERE ub."userId" = ${userId} AND r."state" = 'FINISHED' AND r."finishedOn" IS NULL`;
    return row?.count ?? 0;
  }

  /** The genres of every work in the user's library. */
  genres(userId: string): Promise<WorkGenreRow[]> {
    return this.prisma.$queryRaw<WorkGenreRow[]>`
      SELECT wg."workId", g."slug", g."name"
      FROM "UserBook" ub
      JOIN "WorkGenre" wg ON wg."workId" = ub."workId"
      JOIN "Genre" g ON g."id" = wg."genreId"
      WHERE ub."userId" = ${userId}`;
  }

  /** The authors of every work in the user's library. */
  authors(userId: string): Promise<WorkAuthorRow[]> {
    return this.prisma.$queryRaw<WorkAuthorRow[]>`
      SELECT wa."workId", a."id" AS "authorId", a."name"
      FROM "UserBook" ub
      JOIN "WorkAuthor" wa ON wa."workId" = ub."workId"
      JOIN "Author" a ON a."id" = wa."authorId"
      WHERE ub."userId" = ${userId}
      ORDER BY wa."position"`;
  }
}
