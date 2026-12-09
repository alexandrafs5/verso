import { Inject, Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { PrismaTransaction } from '../../infra/prisma/transaction.js';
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
}
