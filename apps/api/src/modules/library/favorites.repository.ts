import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { PrismaTransaction } from '../../infra/prisma/transaction.js';
import type { Prisma } from '../../generated/prisma/client.js';

const bookSelect = {
  workId: true,
  edition: { select: { coverUrl: true } },
  work: {
    select: {
      id: true,
      title: true,
      authors: {
        orderBy: [{ position: 'asc' }, { authorId: 'asc' }],
        select: { author: { select: { name: true } } },
      },
    },
  },
} satisfies Prisma.UserBookSelect;

export type FavoriteBookRow = Prisma.UserBookGetPayload<{ select: typeof bookSelect }>;

/** Prisma only. Every query is scoped to one user. */
@Injectable()
export class FavoritesRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** Serializes two writes of one user's favorites, so the positions never collide. */
  async lock(tx: PrismaTransaction, userId: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`favorites:${userId}`}))`;
  }

  /** The works, among the given ones, that sit in an active and shown book of the user. */
  async findPinnableWorkIds(
    tx: PrismaTransaction,
    userId: string,
    workIds: string[],
  ): Promise<Set<string>> {
    const rows = await tx.userBook.findMany({
      where: { userId, workId: { in: workIds }, archivedAt: null, hiddenFromProfile: false },
      select: { workId: true },
    });
    return new Set(rows.map((row) => row.workId));
  }

  /** Replaces the whole list; the array index is the position (from 1). */
  async replace(tx: PrismaTransaction, userId: string, workIds: string[]): Promise<void> {
    await tx.profileFavorite.deleteMany({ where: { userId } });
    if (workIds.length === 0) return;
    await tx.profileFavorite.createMany({
      data: workIds.map((workId, index) => ({ userId, workId, position: index + 1 })),
    });
  }

  findBooks(tx: PrismaTransaction, userId: string, workIds: string[]): Promise<FavoriteBookRow[]> {
    return tx.userBook.findMany({
      where: { userId, workId: { in: workIds } },
      select: bookSelect,
    });
  }
}
