import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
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

  findInQueue(workId: string): Promise<AdminWorkRow | null> {
    return this.prisma.work.findFirst({
      where: { id: workId, ...queueWhere(['PENDING', 'REJECTED']) },
      include: rowInclude,
    });
  }
}
