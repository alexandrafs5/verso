import { Inject, Injectable } from '@nestjs/common';
import type { ImportJobDto } from '@verso/shared';
import { v7 as uuidv7 } from 'uuid';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';

export type ImportJobRow = {
  id: string;
  status: ImportJobDto['status'];
  detectedShelves: unknown;
  shelfMapping: unknown;
  totalRows: number;
  processedRows: number;
  importedCount: number;
  needsReviewCount: number;
  error: string | null;
  finishedAt: Date | null;
  createdAt: Date;
};

export type NewImportItem = {
  rowIndex: number;
  raw: Prisma.InputJsonValue;
  status: 'PENDING' | 'SKIPPED';
  message: string | null;
};

const JOB_SELECT = {
  id: true,
  status: true,
  detectedShelves: true,
  shelfMapping: true,
  totalRows: true,
  processedRows: true,
  importedCount: true,
  needsReviewCount: true,
  error: true,
  finishedAt: true,
  createdAt: true,
} as const;

/** Prisma only. Every query is scoped to the owner. */
@Injectable()
export class ImportsRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /**
   * Replaces the user's `AWAITING_MAPPING` job with a new one, in one transaction serialized per
   * user. Returns `null` when a `QUEUED` or `RUNNING` job exists and nothing was changed.
   */
  createReplacing(
    userId: string,
    job: { detectedShelves: Prisma.InputJsonValue; totalRows: number },
    items: readonly NewImportItem[],
  ): Promise<ImportJobRow | null> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`import:${userId}`}))`;
      const open = await tx.importJob.findFirst({
        where: { userId, status: { in: ['QUEUED', 'RUNNING'] } },
        select: { id: true },
      });
      if (open) return null;
      await tx.importJob.deleteMany({ where: { userId, status: 'AWAITING_MAPPING' } });
      const id = uuidv7();
      const created = await tx.importJob.create({
        data: { id, userId, source: 'GOODREADS', ...job },
        select: JOB_SELECT,
      });
      await tx.importItem.createMany({
        data: items.map((item) => ({ id: uuidv7(), importJobId: id, ...item })),
      });
      return created;
    });
  }

  find(userId: string, id: string): Promise<ImportJobRow | null> {
    return this.prisma.importJob.findFirst({ where: { id, userId }, select: JOB_SELECT });
  }

  countSkipped(importJobId: string): Promise<number> {
    return this.prisma.importItem.count({ where: { importJobId, status: 'SKIPPED' } });
  }

  /** True when this call moved the job from `AWAITING_MAPPING` to `QUEUED` (the loser of a race gets false). */
  saveMapping(userId: string, id: string, mapping: Prisma.InputJsonValue): Promise<boolean> {
    return this.prisma.importJob
      .updateMany({
        where: { id, userId, status: 'AWAITING_MAPPING' },
        data: { shelfMapping: mapping, status: 'QUEUED' },
      })
      .then((result) => result.count === 1);
  }
}
