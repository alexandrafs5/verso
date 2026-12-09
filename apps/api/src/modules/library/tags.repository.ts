import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { PrismaTransaction } from '../../infra/prisma/transaction.js';
import type { Prisma } from '../../generated/prisma/client.js';

const tagSelect = {
  id: true,
  name: true,
  color: true,
  // Every link counts, also the ones of archived books: a delete removes them too.
  _count: { select: { books: true } },
} satisfies Prisma.TagSelect;

export type TagRow = Prisma.TagGetPayload<{ select: typeof tagSelect }>;

export type NewTag = Pick<Prisma.TagUncheckedCreateInput, 'id' | 'userId' | 'name' | 'color'>;

/** Prisma only. Every query is scoped to one user. */
@Injectable()
export class TagsRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  findAll(userId: string): Promise<TagRow[]> {
    return this.prisma.tag.findMany({
      where: { userId },
      orderBy: { name: 'asc' },
      select: tagSelect,
    });
  }

  /**
   * Serializes the tag creates of one user until the transaction ends, so two of them cannot both
   * count below the limit. Prisma has no advisory lock, so the query is raw SQL.
   */
  async lockForCreate(tx: PrismaTransaction, userId: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`tags:${userId}`}))`;
  }

  count(tx: PrismaTransaction, userId: string): Promise<number> {
    return tx.tag.count({ where: { userId } });
  }

  create(tx: PrismaTransaction, data: NewTag): Promise<TagRow> {
    return tx.tag.create({ data, select: tagSelect });
  }
}
