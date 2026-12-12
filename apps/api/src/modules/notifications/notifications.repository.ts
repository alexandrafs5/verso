import { Inject, Injectable } from '@nestjs/common';
import type { NotificationType } from '@verso/shared';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { NotificationDraft } from './domain/notification-drafts.js';
import type { NotificationPosition } from './domain/notification-cursor.js';

export type NotificationRow = {
  id: string;
  type: NotificationType;
  data: unknown;
  readAt: Date | null;
  createdAt: Date;
  actor: { id: string; username: string | null; name: string; image: string | null } | null;
};

/**
 * Prisma only. Reads the actor's user row through the relation (the fifth read exception,
 * SPEC 48); it never writes it. Every query is scoped to the recipient.
 */
@Injectable()
export class NotificationsRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /**
   * Creates the row unless an unread one with the same recipient, type and actor exists. True when
   * a row was created. A FOLLOW_REQUEST is never skipped: it replaces the old row, so the request
   * id it carries is always the live one.
   */
  create(id: string, draft: NotificationDraft): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      if (draft.actorId !== null && draft.type === 'FOLLOW_REQUEST') {
        await tx.notification.deleteMany({
          where: { userId: draft.userId, type: draft.type, actorId: draft.actorId },
        });
      } else if (draft.actorId !== null) {
        const unread = await tx.notification.findFirst({
          where: {
            userId: draft.userId,
            type: draft.type,
            actorId: draft.actorId,
            readAt: null,
          },
          select: { id: true },
        });
        if (unread) return false;
      }
      await tx.notification.create({
        data: {
          id,
          userId: draft.userId,
          type: draft.type,
          actorId: draft.actorId,
          data: draft.data as object,
        },
      });
      return true;
    });
  }

  /** Deletes the follow request notification of `actorId` for `userId`. */
  async deleteFollowRequest(userId: string, actorId: string): Promise<void> {
    await this.prisma.notification.deleteMany({
      where: { userId, actorId, type: 'FOLLOW_REQUEST' },
    });
  }

  /** Newest first. Returns up to `take` rows after `after`. */
  list(
    userId: string,
    after: NotificationPosition | null,
    take: number,
  ): Promise<NotificationRow[]> {
    return this.prisma.notification.findMany({
      where: {
        userId,
        ...(after
          ? {
              OR: [{ createdAt: { lt: after.at } }, { createdAt: after.at, id: { lt: after.id } }],
            }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take,
      select: {
        id: true,
        type: true,
        data: true,
        readAt: true,
        createdAt: true,
        actor: { select: { id: true, username: true, name: true, image: true } },
      },
    });
  }

  countUnread(userId: string): Promise<number> {
    return this.prisma.notification.count({ where: { userId, readAt: null } });
  }

  /** True when the row exists for the recipient, read or not. */
  async markRead(id: string, userId: string): Promise<boolean> {
    const { count } = await this.prisma.notification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: new Date() },
    });
    if (count > 0) return true;
    return (await this.prisma.notification.count({ where: { id, userId } })) > 0;
  }

  async markAllRead(userId: string): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  }

  /** Deletes every notification created before `cutoff`, read or not, for all users. */
  async deleteCreatedBefore(cutoff: Date): Promise<number> {
    const { count } = await this.prisma.notification.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    return count;
  }
}
