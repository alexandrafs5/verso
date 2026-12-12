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

export type ClaimedJob = { id: string; userId: string; shelfMapping: unknown };
export type PendingItem = { id: string; rowIndex: number; raw: unknown };
export type RowResult = {
  status: 'IMPORTED' | 'NEEDS_REVIEW' | 'SKIPPED';
  userBookId: string | null;
  message: string | null;
};

export type ReviewItemRow = PendingItem & { message: string | null };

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

  async countItems(importJobId: string): Promise<{ total: number; skipped: number }> {
    const [total, skipped] = await Promise.all([
      this.prisma.importItem.count({ where: { importJobId } }),
      this.prisma.importItem.count({ where: { importJobId, status: 'SKIPPED' } }),
    ]);
    return { total, skipped };
  }

  /** The user's newest job, whatever its status. */
  findLatest(userId: string): Promise<ImportJobRow | null> {
    return this.prisma.importJob.findFirst({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: JOB_SELECT,
    });
  }

  /** `NEEDS_REVIEW` items after row `afterRow`, by row. The caller checks who owns the job. */
  findReviewItems(importJobId: string, afterRow: number, take: number): Promise<ReviewItemRow[]> {
    return this.prisma.importItem.findMany({
      where: { importJobId, status: 'NEEDS_REVIEW', rowIndex: { gt: afterRow } },
      orderBy: { rowIndex: 'asc' },
      take,
      select: { id: true, rowIndex: true, raw: true, message: true },
    });
  }

  findItem(importJobId: string, itemId: string): Promise<PendingItem | null> {
    return this.prisma.importItem.findFirst({
      where: { id: itemId, importJobId },
      select: { id: true, rowIndex: true, raw: true },
    });
  }

  /** True when this call moved the item from `NEEDS_REVIEW` to `RESOLVED`. */
  claimReviewItem(importJobId: string, itemId: string): Promise<boolean> {
    return this.prisma.importItem
      .updateMany({
        where: { id: itemId, importJobId, status: 'NEEDS_REVIEW' },
        data: { status: 'RESOLVED' },
      })
      .then((result) => result.count === 1);
  }

  /** Gives a claimed item back to the review list when adding its book failed. */
  async releaseReviewItem(importJobId: string, itemId: string): Promise<void> {
    await this.prisma.importItem.updateMany({
      where: { id: itemId, importJobId, status: 'RESOLVED', userBookId: null },
      data: { status: 'NEEDS_REVIEW' },
    });
  }

  /** Stores the outcome of a claimed item and moves the counters, in one transaction. */
  async finishReviewItem(
    importJobId: string,
    itemId: string,
    userBookId: string | null,
  ): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.importItem.updateMany({
        where: { id: itemId, importJobId },
        data: { userBookId, message: userBookId ? null : 'ALREADY_IN_LIBRARY' },
      }),
      this.prisma.importJob.update({
        where: { id: importJobId },
        data: {
          importedCount: { increment: userBookId ? 1 : 0 },
          needsReviewCount: { decrement: 1 },
        },
      }),
    ]);
  }

  /** Items of jobs that ended before `before`. The job rows and their counters stay. */
  async deleteItemsFinishedBefore(before: Date): Promise<number> {
    const { count } = await this.prisma.importItem.deleteMany({
      where: {
        importJob: { status: { in: ['COMPLETED', 'FAILED'] }, finishedAt: { lt: before } },
      },
    });
    return count;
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

  // ---- Worker side (SPEC 55): no owner scope, the job id comes from the queue. ----

  /**
   * Takes the job for this worker: one atomic update, so two workers never both get it. A job is
   * free when it is `QUEUED`, or `RUNNING` with no heartbeat since `staleBefore`. Null when not.
   */
  async claim(id: string, now: Date, staleBefore: Date): Promise<ClaimedJob | null> {
    const { count } = await this.prisma.importJob.updateMany({
      where: {
        id,
        OR: [
          { status: 'QUEUED' },
          {
            status: 'RUNNING',
            OR: [{ heartbeatAt: null }, { heartbeatAt: { lt: staleBefore } }],
          },
        ],
      },
      data: { status: 'RUNNING', heartbeatAt: now },
    });
    if (count === 0) return null;
    return this.prisma.importJob.findUnique({
      where: { id },
      select: { id: true, userId: true, shelfMapping: true },
    });
  }

  /** The next `PENDING` items of a job, by row. */
  nextPending(importJobId: string, take: number): Promise<PendingItem[]> {
    return this.prisma.importItem.findMany({
      where: { importJobId, status: 'PENDING' },
      orderBy: { rowIndex: 'asc' },
      take,
      select: { id: true, rowIndex: true, raw: true },
    });
  }

  /**
   * Stores the result of one row and moves the counters and heartbeat, in one transaction. A row
   * that is no longer `PENDING` is left as it is: false.
   */
  recordRow(importJobId: string, itemId: string, result: RowResult, now: Date): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.importItem.updateMany({
        where: { id: itemId, importJobId, status: 'PENDING' },
        data: {
          status: result.status,
          userBookId: result.userBookId,
          message: result.message,
        },
      });
      if (count === 0) return false;
      await tx.importJob.update({
        where: { id: importJobId },
        data: {
          processedRows: { increment: 1 },
          importedCount: { increment: result.status === 'IMPORTED' ? 1 : 0 },
          needsReviewCount: { increment: result.status === 'NEEDS_REVIEW' ? 1 : 0 },
          heartbeatAt: now,
        },
      });
      return true;
    });
  }

  /** True when this call moved the job from `RUNNING` to `COMPLETED`. */
  complete(id: string, now: Date): Promise<boolean> {
    return this.prisma.importJob
      .updateMany({
        where: { id, status: 'RUNNING' },
        data: { status: 'COMPLETED', finishedAt: now, heartbeatAt: now },
      })
      .then((result) => result.count === 1);
  }

  /** True when this call moved the job from `RUNNING` to `FAILED`. */
  fail(id: string, error: string, now: Date): Promise<boolean> {
    return this.prisma.importJob
      .updateMany({
        where: { id, status: 'RUNNING' },
        data: { status: 'FAILED', error, finishedAt: now },
      })
      .then((result) => result.count === 1);
  }

  /** Ids of the jobs a worker should pick up: `QUEUED` or `RUNNING` with no sign of life since `before`. */
  async findStale(before: Date): Promise<string[]> {
    const rows = await this.prisma.importJob.findMany({
      where: {
        status: { in: ['QUEUED', 'RUNNING'] },
        OR: [{ heartbeatAt: { lt: before } }, { heartbeatAt: null, updatedAt: { lt: before } }],
      },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }
}
