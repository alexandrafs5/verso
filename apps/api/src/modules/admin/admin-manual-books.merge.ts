import type { PrismaTransaction } from '../../infra/prisma/transaction.js';
import { favoriteAction, type PlanUserBook, planUserMerge } from './domain/merge-plan.js';

const bookInclude = {
  readings: { select: { id: true, number: true, state: true } },
  review: { select: { id: true } },
  tags: { select: { tagId: true } },
} as const;

const toPlanBook = (row: {
  id: string;
  readings: Array<{ id: string; number: number; state: PlanUserBook['readings'][number]['state'] }>;
  review: { id: string } | null;
  tags: Array<{ tagId: string }>;
}): PlanUserBook => ({
  id: row.id,
  readings: row.readings,
  hasReview: row.review !== null,
  tagIds: row.tags.map((t) => t.tagId),
});

/**
 * Moves the data of every holder of `sourceWorkId` to the target work, inside the caller's
 * transaction (SPEC 51). Returns how many users held the source. This is the one place that writes
 * library, reading, annotation and review rows from outside their modules.
 */
export async function moveHoldersToTarget(
  tx: PrismaTransaction,
  sourceWorkId: string,
  target: { workId: string; editionId: string },
): Promise<number> {
  const sourceBooks = await tx.userBook.findMany({
    where: { workId: sourceWorkId },
    include: bookInclude,
  });
  const targetBooks = await tx.userBook.findMany({
    where: { workId: target.workId, userId: { in: sourceBooks.map((b) => b.userId) } },
    include: bookInclude,
  });
  const targetByUser = new Map(targetBooks.map((b) => [b.userId, b]));

  for (const book of sourceBooks) {
    const held = targetByUser.get(book.userId);
    const plan = planUserMerge({
      userId: book.userId,
      source: toPlanBook(book),
      target: held ? toPlanBook(held) : null,
    });

    if (plan.kind === 'repoint') {
      await tx.userBook.update({
        where: { id: plan.userBookId },
        data: { workId: target.workId, editionId: target.editionId },
      });
      await tx.review.updateMany({
        where: { userBookId: plan.userBookId },
        data: { workId: target.workId },
      });
      continue;
    }

    for (const reading of plan.readings) {
      await tx.reading.update({
        where: { id: reading.id },
        data: {
          userBookId: plan.targetUserBookId,
          number: reading.number,
          state: reading.state,
        },
      });
    }
    await tx.annotation.updateMany({
      where: { userBookId: plan.sourceUserBookId },
      data: { userBookId: plan.targetUserBookId },
    });
    if (plan.moveReview) {
      await tx.review.updateMany({
        where: { userBookId: plan.sourceUserBookId },
        data: { userBookId: plan.targetUserBookId, workId: target.workId },
      });
    }
    if (plan.dropReview) {
      await tx.review.deleteMany({ where: { userBookId: plan.sourceUserBookId } });
    }
    await tx.userBookTag.updateMany({
      where: { userBookId: plan.sourceUserBookId, tagId: { in: plan.tagIdsToMove } },
      data: { userBookId: plan.targetUserBookId },
    });
    // What is left (clashing tags) goes with the empty source UserBook.
    await tx.userBook.delete({ where: { id: plan.sourceUserBookId } });
  }

  const favorites = await tx.profileFavorite.findMany({ where: { workId: sourceWorkId } });
  if (favorites.length > 0) {
    const already = await tx.profileFavorite.findMany({
      where: { workId: target.workId, userId: { in: favorites.map((f) => f.userId) } },
      select: { userId: true },
    });
    const alreadyUsers = new Set(already.map((f) => f.userId));
    for (const fav of favorites) {
      const where = { userId_position: { userId: fav.userId, position: fav.position } };
      if (favoriteAction(alreadyUsers.has(fav.userId)) === 'delete') {
        await tx.profileFavorite.delete({ where });
      } else {
        await tx.profileFavorite.update({ where, data: { workId: target.workId } });
      }
    }
  }

  return sourceBooks.length;
}
