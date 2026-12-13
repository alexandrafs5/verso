import { Inject, Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { PrismaTransaction } from '../../infra/prisma/transaction.js';
import type { LedgerRow, LedgerSession } from './domain/session-ledger.js';
import type { LocalDate, ReadingData } from './domain/reading-lifecycle.js';

/** `@db.Date` columns take a Date at UTC midnight. */
const toDate = (date: LocalDate | null): Date | null =>
  date === null ? null : new Date(`${date}T00:00:00.000Z`);

const toLocalDate = (date: Date | null): LocalDate | null =>
  date === null ? null : date.toISOString().slice(0, 10);

/** Prisma only. */
@Injectable()
export class ReadingRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async create(tx: PrismaTransaction, userBookId: string, reading: ReadingData): Promise<void> {
    await tx.reading.create({
      data: {
        id: uuidv7(),
        userBookId,
        number: reading.number,
        state: reading.state,
        startedOn: toDate(reading.startedOn),
        finishedOn: toDate(reading.finishedOn),
        currentPage: reading.currentPage,
        percentBp: reading.percentBp,
      },
    });
  }

  /** Every reading of the user's books with its sessions, for the export (SPEC 57). */
  listForExport(userId: string) {
    return this.prisma.reading.findMany({
      where: { userBook: { userId } },
      orderBy: [{ userBookId: 'asc' }, { number: 'asc' }],
      include: { sessions: { orderBy: [{ localDate: 'asc' }, { createdAt: 'asc' }] } },
    });
  }

  /** Every reading of one book. */
  async list(tx: PrismaTransaction, userBookId: string): Promise<ReadingData[]> {
    const rows = await tx.reading.findMany({ where: { userBookId }, orderBy: { number: 'asc' } });
    return rows.map((row) => ({
      number: row.number,
      state: row.state,
      startedOn: toLocalDate(row.startedOn),
      finishedOn: toLocalDate(row.finishedOn),
      currentPage: row.currentPage,
      percentBp: row.percentBp,
    }));
  }

  /** A reading is identified by its number within the book. */
  async update(
    tx: PrismaTransaction,
    userBookId: string,
    number: number,
    patch: Partial<Omit<ReadingData, 'number'>>,
  ): Promise<void> {
    const { startedOn, finishedOn, ...rest } = patch;
    await tx.reading.update({
      where: { userBookId_number: { userBookId, number } },
      data: {
        ...rest,
        ...(startedOn !== undefined ? { startedOn: toDate(startedOn) } : {}),
        ...(finishedOn !== undefined ? { finishedOn: toDate(finishedOn) } : {}),
      },
    });
  }

  async delete(tx: PrismaTransaction, userBookId: string, number: number): Promise<void> {
    await tx.reading.delete({ where: { userBookId_number: { userBookId, number } } });
  }

  /** Books without a FINISHED reading have no entry. */
  async countFinished(userBookIds: string[], tx?: PrismaTransaction): Promise<Map<string, number>> {
    const groups = await (tx ?? this.prisma).reading.groupBy({
      by: ['userBookId'],
      where: { userBookId: { in: userBookIds }, state: 'FINISHED' },
      _count: { _all: true },
    });
    return new Map(groups.map((group) => [group.userBookId, group._count._all]));
  }

  /** The IN_PROGRESS reading of a book, or null. */
  async findOpen(tx: PrismaTransaction, userBookId: string): Promise<ReadingRef | null> {
    const row = await tx.reading.findFirst({ where: { userBookId, state: 'IN_PROGRESS' } });
    return row && toRef(row);
  }

  async createSession(
    tx: PrismaTransaction,
    data: {
      readingId: string;
      userId: string;
      localDate: LocalDate;
      pageCount: number | null;
      toPage: number | null;
      toPercentBp: number;
    },
  ): Promise<string> {
    const id = uuidv7();
    await tx.readingSession.create({
      data: {
        id,
        readingId: data.readingId,
        userId: data.userId,
        localDate: toDate(data.localDate) as Date,
        pageCount: data.pageCount,
        toPage: data.toPage,
        toPercentBp: data.toPercentBp,
        // Derived: the ledger overwrites them right after.
        fromPercentBp: 0,
      },
    });
    return id;
  }

  async updateSession(
    tx: PrismaTransaction,
    id: string,
    patch: {
      localDate?: LocalDate;
      pageCount?: number | null;
      toPage?: number | null;
      toPercentBp?: number;
    },
  ): Promise<void> {
    const { localDate, ...rest } = patch;
    await tx.readingSession.update({
      where: { id },
      data: {
        ...rest,
        ...(localDate !== undefined ? { localDate: toDate(localDate) as Date } : {}),
      },
    });
  }

  async deleteSession(tx: PrismaTransaction, id: string): Promise<void> {
    await tx.readingSession.delete({ where: { id } });
  }

  /** A session of the user with its reading, or null for a missing or foreign one. */
  async findSession(tx: PrismaTransaction, userId: string, id: string): Promise<SessionRef | null> {
    const row = await tx.readingSession.findFirst({
      where: { id, userId },
      include: { reading: true },
    });
    return (
      row && {
        id: row.id,
        localDate: toLocalDate(row.localDate) as LocalDate,
        pageCount: row.pageCount,
        toPage: row.toPage,
        toPercentBp: row.toPercentBp,
        reading: toRef(row.reading),
      }
    );
  }

  /** The book a session of the user belongs to, or null. Read before the book is locked. */
  async findSessionBookId(userId: string, id: string): Promise<string | null> {
    const row = await this.prisma.readingSession.findFirst({
      where: { id, userId },
      select: { reading: { select: { userBookId: true } } },
    });
    return row?.reading.userBookId ?? null;
  }

  /** Every session of one reading, in the shape the ledger takes. */
  async sessionsOf(tx: PrismaTransaction, readingId: string): Promise<LedgerSession[]> {
    const rows = await tx.readingSession.findMany({ where: { readingId } });
    return rows.map((row) => ({
      id: row.id,
      localDate: toLocalDate(row.localDate) as LocalDate,
      createdAt: row.createdAt.getTime(),
      pageCount: row.pageCount,
      toPercentBp: row.toPercentBp,
      toPage: row.toPage,
    }));
  }

  /** Writes the derived columns of the ledger rows. */
  async writeLedger(tx: PrismaTransaction, rows: readonly LedgerRow[]): Promise<void> {
    for (const row of rows) {
      await tx.readingSession.update({
        where: { id: row.id },
        data: {
          fromPercentBp: row.fromPercentBp,
          fromPage: row.fromPage,
          pagesRead: row.pagesRead,
        },
      });
    }
  }

  async setProgress(
    tx: PrismaTransaction,
    readingId: string,
    progress: { percentBp: number; currentPage: number | null },
  ): Promise<void> {
    await tx.reading.update({ where: { id: readingId }, data: progress });
  }

  /** One page of the sessions of a book, newest first. Fetches `limit + 1` to see a next page. */
  async listForBook(
    userBookId: string,
    after: { localDate: LocalDate; createdAt: Date; id: string } | null,
    limit: number,
  ): Promise<SessionRow[]> {
    const rows = await this.prisma.readingSession.findMany({
      where: {
        reading: { userBookId },
        ...(after
          ? {
              OR: [
                { localDate: { lt: toDate(after.localDate) as Date } },
                {
                  localDate: toDate(after.localDate) as Date,
                  OR: [
                    { createdAt: { lt: after.createdAt } },
                    { createdAt: after.createdAt, id: { lt: after.id } },
                  ],
                },
              ],
            }
          : {}),
      },
      orderBy: [{ localDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: { reading: { select: { number: true } } },
    });
    return rows.map((row) => toSessionRow(row, row.reading.number));
  }

  /** One session with its reading number. */
  async sessionRow(tx: PrismaTransaction, id: string): Promise<SessionRow> {
    const row = await tx.readingSession.findUniqueOrThrow({
      where: { id },
      include: { reading: { select: { number: true } } },
    });
    return toSessionRow(row, row.reading.number);
  }

  /** The distinct local dates with a session, for the streak. */
  async sessionDates(userId: string, tx?: PrismaTransaction): Promise<LocalDate[]> {
    const rows = await (tx ?? this.prisma).readingSession.findMany({
      where: { userId },
      select: { localDate: true },
      distinct: ['localDate'],
    });
    return rows.map((row) => toLocalDate(row.localDate) as LocalDate);
  }

  /** The sessions dated from `from` to `to`, both included, with the book each belongs to. */
  async sessionsBetween(userId: string, from: LocalDate, to: LocalDate) {
    const rows = await this.prisma.readingSession.findMany({
      where: {
        userId,
        localDate: { gte: toDate(from) as Date, lte: toDate(to) as Date },
      },
      select: {
        pagesRead: true,
        fromPercentBp: true,
        toPercentBp: true,
        reading: { select: { userBookId: true } },
      },
    });
    return rows.map(({ reading, ...session }) => ({ ...session, userBookId: reading.userBookId }));
  }

  /** FINISHED readings with a finish date from `from` to `to`, both included (SPEC 29). */
  async countFinishedBetween(userId: string, from: LocalDate, to: LocalDate): Promise<number> {
    return this.prisma.reading.count({
      where: {
        state: 'FINISHED',
        finishedOn: { gte: toDate(from) as Date, lte: toDate(to) as Date },
        userBook: { userId },
      },
    });
  }

  /** Every reading of a book with its id, highest number first (SPEC 28). */
  async readingsOf(userBookId: string): Promise<ReadingRow[]> {
    const rows = await this.prisma.reading.findMany({
      where: { userBookId },
      orderBy: { number: 'desc' },
    });
    return rows.map(toReadingRow);
  }

  /** The book a reading of the user belongs to, or null. Read before the book is locked. */
  async findReadingBookId(userId: string, id: string): Promise<string | null> {
    const row = await this.prisma.reading.findFirst({
      where: { id, userBook: { userId } },
      select: { userBookId: true },
    });
    return row?.userBookId ?? null;
  }

  /** A reading of the user, or null for a missing or foreign one. */
  async findReadingOf(
    tx: PrismaTransaction,
    userId: string,
    id: string,
  ): Promise<ReadingRow | null> {
    const row = await tx.reading.findFirst({ where: { id, userBook: { userId } } });
    return row && toReadingRow(row);
  }

  async setDates(
    tx: PrismaTransaction,
    id: string,
    dates: { startedOn: LocalDate | null; finishedOn: LocalDate | null },
  ): Promise<ReadingRow> {
    const row = await tx.reading.update({
      where: { id },
      data: { startedOn: toDate(dates.startedOn), finishedOn: toDate(dates.finishedOn) },
    });
    return toReadingRow(row);
  }

  /** A reading by id, inside a transaction. */
  async findReading(tx: PrismaTransaction, id: string): Promise<ReadingRef> {
    return toRef(await tx.reading.findUniqueOrThrow({ where: { id } }));
  }
}

export type ReadingRow = {
  id: string;
  number: number;
  state: 'IN_PROGRESS' | 'FINISHED' | 'ABANDONED';
  startedOn: LocalDate | null;
  finishedOn: LocalDate | null;
  currentPage: number | null;
  percentBp: number;
};

function toReadingRow(row: {
  id: string;
  number: number;
  state: ReadingRow['state'];
  startedOn: Date | null;
  finishedOn: Date | null;
  currentPage: number | null;
  percentBp: number;
}): ReadingRow {
  return {
    id: row.id,
    number: row.number,
    state: row.state,
    startedOn: toLocalDate(row.startedOn),
    finishedOn: toLocalDate(row.finishedOn),
    currentPage: row.currentPage,
    percentBp: row.percentBp,
  };
}

export type ReadingRef = {
  id: string;
  number: number;
  state: 'IN_PROGRESS' | 'FINISHED' | 'ABANDONED';
  percentBp: number;
  currentPage: number | null;
};

export type SessionRef = {
  id: string;
  localDate: LocalDate;
  pageCount: number | null;
  toPage: number | null;
  toPercentBp: number;
  reading: ReadingRef;
};

export type SessionRow = {
  id: string;
  readingNumber: number;
  localDate: LocalDate;
  createdAt: Date;
  fromPage: number | null;
  toPage: number | null;
  fromPercentBp: number;
  toPercentBp: number;
  pagesRead: number | null;
};

function toRef(row: {
  id: string;
  number: number;
  state: ReadingRef['state'];
  percentBp: number;
  currentPage: number | null;
}): ReadingRef {
  return {
    id: row.id,
    number: row.number,
    state: row.state,
    percentBp: row.percentBp,
    currentPage: row.currentPage,
  };
}

function toSessionRow(
  row: {
    id: string;
    localDate: Date;
    createdAt: Date;
    fromPage: number | null;
    toPage: number | null;
    fromPercentBp: number;
    toPercentBp: number;
    pagesRead: number | null;
  },
  readingNumber: number,
): SessionRow {
  return {
    id: row.id,
    readingNumber,
    localDate: toLocalDate(row.localDate) as LocalDate,
    createdAt: row.createdAt,
    fromPage: row.fromPage,
    toPage: row.toPage,
    fromPercentBp: row.fromPercentBp,
    toPercentBp: row.toPercentBp,
    pagesRead: row.pagesRead,
  };
}
