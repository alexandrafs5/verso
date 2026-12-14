import { Inject, Injectable } from '@nestjs/common';
import type { AnnotationType, InheritableVisibility } from '@verso/shared';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { PrismaTransaction } from '../../infra/prisma/transaction.js';
import type { AnnotationPosition } from './domain/annotation-cursor.js';
import type { AnnotationRecord } from './domain/annotation-view.js';

const withNotes = {
  notes: { orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }] },
};

export type AnnotationData = {
  page: number | null;
  percentBp: number | null;
  text: string | null;
  visibility: InheritableVisibility;
};

/** Prisma only. */
@Injectable()
export class AnnotationsRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** Every annotation of the user with its notes, for the export (SPEC 57). */
  listForExport(userId: string) {
    return this.prisma.annotation.findMany({
      where: { userId },
      orderBy: [{ percentBp: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      include: withNotes,
    });
  }

  /** One page of the annotations of a book, by position. Fetches `limit + 1` to see a next page. */
  listForBook(
    userBookId: string,
    after: AnnotationPosition | null,
    limit: number,
  ): Promise<AnnotationRecord[]> {
    return this.prisma.annotation.findMany({
      where: {
        userBookId,
        ...(after
          ? {
              OR: [
                { percentBp: { gt: after.percentBp } },
                {
                  percentBp: after.percentBp,
                  OR: [
                    { createdAt: { gt: after.createdAt } },
                    { createdAt: after.createdAt, id: { gt: after.id } },
                  ],
                },
              ],
            }
          : {}),
      },
      orderBy: [{ percentBp: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      include: withNotes,
    });
  }

  /** The newest highlights of the user, leaving out those of the given books. */
  latestHighlights(userId: string, excludedUserBookIds: string[], limit: number) {
    return this.prisma.annotation.findMany({
      where: { userId, type: 'HIGHLIGHT', userBookId: { notIn: excludedUserBookIds } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: { id: true, userBookId: true, text: true, page: true, percentBp: true },
    });
  }

  /** The book an annotation of the user belongs to, or null. Read before the book is locked. */
  async findBookId(userId: string, id: string): Promise<string | null> {
    const row = await this.prisma.annotation.findFirst({
      where: { id, userId },
      select: { userBookId: true },
    });
    return row?.userBookId ?? null;
  }

  /** The distinct percents of a book's annotations, to move their pages in one write each. */
  async percentsOf(tx: PrismaTransaction, userBookId: string): Promise<number[]> {
    const rows = await tx.annotation.findMany({
      where: { userBookId, percentBp: { not: null } },
      select: { percentBp: true },
      distinct: ['percentBp'],
    });
    return rows.map((row) => row.percentBp as number);
  }

  async setPage(
    tx: PrismaTransaction,
    userBookId: string,
    percentBp: number,
    page: number | null,
  ): Promise<void> {
    await tx.annotation.updateMany({ where: { userBookId, percentBp }, data: { page } });
  }

  /** The annotation and the book a note of the user belongs to, or null. */
  async findNoteRef(
    userId: string,
    id: string,
  ): Promise<{ annotationId: string; userBookId: string } | null> {
    const row = await this.prisma.note.findFirst({
      where: { id, userId },
      select: { annotationId: true, annotation: { select: { userBookId: true } } },
    });
    return row && { annotationId: row.annotationId, userBookId: row.annotation.userBookId };
  }

  async createNote(
    tx: PrismaTransaction,
    data: {
      id: string;
      annotationId: string;
      userId: string;
      body: string;
      visibility: InheritableVisibility;
    },
  ): Promise<void> {
    await tx.note.create({ data });
  }

  async updateNote(
    tx: PrismaTransaction,
    id: string,
    data: { body?: string; visibility?: InheritableVisibility },
  ): Promise<void> {
    await tx.note.update({ where: { id }, data });
  }

  async deleteNote(tx: PrismaTransaction, id: string): Promise<void> {
    await tx.note.delete({ where: { id } });
  }

  /** An annotation of the user with its notes, or null for a missing or foreign one. */
  find(tx: PrismaTransaction, userId: string, id: string): Promise<AnnotationRecord | null> {
    return tx.annotation.findFirst({ where: { id, userId }, include: withNotes });
  }

  async create(
    tx: PrismaTransaction,
    data: AnnotationData & {
      id: string;
      userBookId: string;
      userId: string;
      type: AnnotationType;
    },
  ): Promise<void> {
    await tx.annotation.create({ data });
  }

  async update(tx: PrismaTransaction, id: string, data: Partial<AnnotationData>): Promise<void> {
    await tx.annotation.update({ where: { id }, data });
  }

  /** The database removes the notes with the annotation (cascade). */
  async delete(tx: PrismaTransaction, id: string): Promise<void> {
    await tx.annotation.delete({ where: { id } });
  }
}
