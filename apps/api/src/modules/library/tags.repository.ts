import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { PrismaTransaction } from '../../infra/prisma/transaction.js';
import { Prisma } from '../../generated/prisma/client.js';

const tagSelect = {
  id: true,
  name: true,
  color: true,
  // Every link counts, also the ones of archived books: a delete removes them too.
  _count: { select: { books: true } },
} satisfies Prisma.TagSelect;

export type TagRow = Prisma.TagGetPayload<{ select: typeof tagSelect }>;

export type NewTag = Pick<Prisma.TagUncheckedCreateInput, 'id' | 'userId' | 'name' | 'color'>;

export type BookTagRow = Pick<TagRow, 'id' | 'name' | 'color'>;

export type TagChange = Partial<Pick<NewTag, 'name' | 'color'>>;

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

  /** Every tag of the user, in a transaction. At most `TAGS_PER_USER_MAX` rows. */
  findAllIn(tx: PrismaTransaction, userId: string): Promise<BookTagRow[]> {
    return tx.tag.findMany({ where: { userId }, select: { id: true, name: true, color: true } });
  }

  create(tx: PrismaTransaction, data: NewTag): Promise<TagRow> {
    return tx.tag.create({ data, select: tagSelect });
  }

  /** The changed tag, or null for a missing or foreign one. */
  update(userId: string, id: string, data: TagChange): Promise<TagRow | null> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.tag.updateMany({ where: { id, userId }, data });
      return count === 0 ? null : tx.tag.findUnique({ where: { id }, select: tagSelect });
    });
  }

  /** Deletes the tag and, by cascade, its links. False for a missing or foreign one. */
  async delete(userId: string, id: string): Promise<boolean> {
    const { count } = await this.prisma.tag.deleteMany({ where: { id, userId } });
    return count > 0;
  }

  /**
   * The user's tags among these ids, by name, with a share lock until the transaction ends: a
   * parallel delete waits, so it cannot take a tag away between this read and the links.
   * Prisma has no row lock, so the query is raw SQL.
   */
  lockOwned(tx: PrismaTransaction, userId: string, ids: string[]): Promise<BookTagRow[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return tx.$queryRaw<BookTagRow[]>`
      SELECT "id", "name"::text AS "name", "color"::text AS "color" FROM "Tag"
      WHERE "userId" = ${userId} AND "id" IN (${Prisma.join(ids)})
      ORDER BY "Tag"."name"
      FOR SHARE`;
  }

  /** Makes the book's links exactly these, and leaves the ones it already has untouched. */
  async setBookTags(tx: PrismaTransaction, userBookId: string, tagIds: string[]): Promise<void> {
    await tx.userBookTag.deleteMany({ where: { userBookId, tagId: { notIn: tagIds } } });
    await tx.userBookTag.createMany({
      data: tagIds.map((tagId) => ({ userBookId, tagId })),
      skipDuplicates: true,
    });
  }
}
