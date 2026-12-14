import { Inject, Injectable } from '@nestjs/common';
import type { BookStatus, InheritableVisibility, ProgressStyle } from '@verso/shared';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { PrismaTransaction } from '../../infra/prisma/transaction.js';
import type { Prisma } from '../../generated/prisma/client.js';

export type NewUserBook = Pick<
  Prisma.UserBookUncheckedCreateInput,
  'id' | 'userId' | 'workId' | 'editionId' | 'status'
>;

export type LockedBook = {
  workId: string;
  status: BookStatus;
  rating: number | null;
  annotationVisibility: InheritableVisibility;
  edition: { id: string; olEditionKey: string | null; pageCount: number | null };
};

export type OwnedBook = LockedBook & { archivedAt: Date | null };

/** Prisma only. Every query is scoped to one user. */
@Injectable()
export class LibraryRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** The user's book of a work, archived or not, or null. */
  findByWork(
    userId: string,
    workId: string,
  ): Promise<{ id: string; archivedAt: Date | null } | null> {
    return this.prisma.userBook.findUnique({
      where: { userId_workId: { userId, workId } },
      select: { id: true, archivedAt: true },
    });
  }

  /** The work of one active book of the user, or null for a missing, foreign or archived one. */
  async findActiveWorkId(userId: string, id: string): Promise<string | null> {
    const book = await this.prisma.userBook.findFirst({
      where: { id, userId, archivedAt: null },
      select: { workId: true },
    });
    return book?.workId ?? null;
  }

  /** The annotation visibility of one active book of the user, or null. */
  async findActiveVisibility(userId: string, id: string): Promise<InheritableVisibility | null> {
    const book = await this.prisma.userBook.findFirst({
      where: { id, userId, archivedAt: null },
      select: { annotationVisibility: true },
    });
    return book?.annotationVisibility ?? null;
  }

  async setEdition(
    tx: PrismaTransaction,
    userId: string,
    id: string,
    editionId: string,
  ): Promise<void> {
    await tx.userBook.update({ where: { id, userId }, data: { editionId } });
  }

  async setProgressStyle(
    tx: PrismaTransaction,
    userId: string,
    id: string,
    progressStyle: ProgressStyle,
  ): Promise<void> {
    await tx.userBook.update({ where: { id, userId }, data: { progressStyle } });
  }

  async setPrivacy(
    tx: PrismaTransaction,
    userId: string,
    id: string,
    privacy: { hiddenFromProfile?: boolean; annotationVisibility?: InheritableVisibility },
  ): Promise<void> {
    await tx.userBook.update({ where: { id, userId }, data: privacy });
  }

  async setRating(
    tx: PrismaTransaction,
    userId: string,
    id: string,
    rating: number | null,
  ): Promise<void> {
    await tx.userBook.update({ where: { id, userId }, data: { rating } });
  }

  /** The saved edition of a book the transaction holds. */
  async findEdition(
    tx: PrismaTransaction,
    userId: string,
    id: string,
  ): Promise<LockedBook['edition']> {
    const book = await tx.userBook.findUniqueOrThrow({
      where: { id, userId },
      select: { edition: { select: { id: true, olEditionKey: true, pageCount: true } } },
    });
    return book.edition;
  }

  async create(tx: PrismaTransaction, data: NewUserBook): Promise<void> {
    await tx.userBook.create({ data });
  }

  /**
   * Locks one active book of the user until the transaction ends, and returns what a status change
   * needs. Null for a missing, foreign or archived book. A second change of the same book waits
   * here and then sees the new state. Prisma has no row lock, so the query is raw SQL.
   */
  async lockActive(tx: PrismaTransaction, userId: string, id: string): Promise<LockedBook | null> {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "UserBook"
      WHERE "id" = ${id} AND "userId" = ${userId} AND "archivedAt" IS NULL
      FOR UPDATE`;
    if (locked.length === 0) return null;
    return tx.userBook.findUniqueOrThrow({
      where: { id, userId },
      select: {
        workId: true,
        status: true,
        rating: true,
        annotationVisibility: true,
        edition: { select: { id: true, olEditionKey: true, pageCount: true } },
      },
    });
  }

  /** As `lockActive`, but also for an archived book (SPEC 24). Null for a missing or foreign one. */
  async lockOwned(tx: PrismaTransaction, userId: string, id: string): Promise<OwnedBook | null> {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "UserBook"
      WHERE "id" = ${id} AND "userId" = ${userId}
      FOR UPDATE`;
    if (locked.length === 0) return null;
    return tx.userBook.findUniqueOrThrow({
      where: { id, userId },
      select: {
        workId: true,
        status: true,
        rating: true,
        archivedAt: true,
        annotationVisibility: true,
        edition: { select: { id: true, olEditionKey: true, pageCount: true } },
      },
    });
  }

  async setArchivedAt(
    tx: PrismaTransaction,
    userId: string,
    id: string,
    archivedAt: Date | null,
  ): Promise<void> {
    await tx.userBook.update({ where: { id, userId }, data: { archivedAt } });
  }

  /** The database removes the readings and the tag links with the book (cascade). */
  async delete(tx: PrismaTransaction, userId: string, id: string): Promise<void> {
    await tx.userBook.delete({ where: { id, userId } });
  }

  async setStatus(
    tx: PrismaTransaction,
    userId: string,
    id: string,
    status: BookStatus,
  ): Promise<void> {
    await tx.userBook.update({ where: { id, userId }, data: { status } });
  }
}
