import { Inject, Injectable } from '@nestjs/common';
import { moveHoldersToTarget } from './admin-manual-books.merge.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { ReviewStatusName } from './domain/review-transition.js';
import type { Prisma } from '../../generated/prisma/client.js';

const rowInclude = {
  authors: { orderBy: { position: 'asc' }, include: { author: true } },
  createdBy: { select: { id: true, username: true, name: true } },
  editions: { orderBy: { createdAt: 'asc' }, take: 1 },
  genres: { include: { genre: true } },
  series: true,
  _count: { select: { userBooks: true } },
} satisfies Prisma.WorkInclude;

export type AdminWorkRow = Prisma.WorkGetPayload<{ include: typeof rowInclude }>;

export type ReviewStatusFilter = 'PENDING' | 'REJECTED';

/** The works the admin queue can show: manual books still in review. */
const queueWhere = (statuses: ReviewStatusFilter[]): Prisma.WorkWhereInput => ({
  source: 'MANUAL',
  reviewStatus: { in: statuses },
});

/**
 * Prisma only. Reads and writes the manual-book queue. The merge transaction also writes library,
 * reading, annotation and review rows: the sixth recorded exception in ARCHITECTURE §7.
 */
@Injectable()
export class AdminManualBooksRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  list(status: ReviewStatusFilter, limit: number): Promise<AdminWorkRow[]> {
    return this.prisma.work.findMany({
      where: queueWhere([status]),
      include: rowInclude,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: limit,
    });
  }

  /**
   * Moves a PENDING manual book to a new review status in one conditional update, so two admin
   * actions at once cannot both win. Returns false when the work was not PENDING.
   */
  async decide(
    workId: string,
    data: { reviewStatus: 'APPROVED' | 'REJECTED'; catalogStatus?: 'PUBLIC' },
  ): Promise<boolean> {
    const { count } = await this.prisma.work.updateMany({
      where: { id: workId, source: 'MANUAL', reviewStatus: 'PENDING' },
      data,
    });
    return count === 1;
  }

  /** The catalog status of a saved work. */
  async findCatalogStatus(workId: string): Promise<'PUBLIC' | 'PRIVATE' | null> {
    const row = await this.prisma.work.findUnique({
      where: { id: workId },
      select: { catalogStatus: true },
    });
    return row?.catalogStatus ?? null;
  }

  /**
   * Marks the source MERGED (a conditional update, so it also serializes concurrent admin actions)
   * and moves every holder's data to the target, all in one transaction. Returns the number of
   * users moved, or null when the source was not PENDING any more.
   */
  merge(
    sourceWorkId: string,
    target: { workId: string; editionId: string },
  ): Promise<number | null> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.work.updateMany({
        where: { id: sourceWorkId, source: 'MANUAL', reviewStatus: 'PENDING' },
        data: { reviewStatus: 'MERGED', mergedIntoId: target.workId },
      });
      if (count !== 1) return null;
      return moveHoldersToTarget(tx, sourceWorkId, target);
    });
  }

  /** A manual book in any review state. */
  findAnyManual(workId: string): Promise<{
    id: string;
    title: string;
    createdById: string | null;
    reviewStatus: ReviewStatusName;
  } | null> {
    return this.prisma.work.findFirst({
      where: { id: workId, source: 'MANUAL' },
      select: { id: true, title: true, createdById: true, reviewStatus: true },
    });
  }

  findInQueue(workId: string): Promise<AdminWorkRow | null> {
    return this.prisma.work.findFirst({
      where: { id: workId, ...queueWhere(['PENDING', 'REJECTED']) },
      include: rowInclude,
    });
  }
}
