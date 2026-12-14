import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  ErrorCode,
  type NotificationItem,
  type NotificationListQuery,
  type NotificationListResponse,
  type UnreadCountResponse,
} from '@verso/shared';
import { v7 as uuidv7 } from 'uuid';
import { ApiException } from '../../common/api-exception.js';
import {
  decodeNotificationCursor,
  encodeNotificationCursor,
} from './domain/notification-cursor.js';
import type { NotificationDraft } from './domain/notification-drafts.js';
import { type NotificationRow, NotificationsRepository } from './notifications.repository.js';

/** In-app notifications. Every read and write acts on the session user (SPEC 48). */
@Injectable()
export class NotificationsService {
  constructor(@Inject(NotificationsRepository) private readonly repo: NotificationsRepository) {}

  /** Called by the listener. A null draft or an unread duplicate writes nothing. */
  async notify(draft: NotificationDraft | null): Promise<void> {
    if (draft) await this.repo.create(uuidv7(), draft);
  }

  /** The request was answered or cancelled: its notification has nothing left to offer. */
  clearFollowRequest(userId: string, actorId: string): Promise<void> {
    return this.repo.deleteFollowRequest(userId, actorId);
  }

  /** Retention cleanup (SPEC 49). Returns how many rows went. Spans all users. */
  deleteOlderThan(cutoff: Date): Promise<number> {
    return this.repo.deleteCreatedBefore(cutoff);
  }

  async list(userId: string, query: NotificationListQuery): Promise<NotificationListResponse> {
    const after = query.cursor === undefined ? null : decodeNotificationCursor(query.cursor);
    if (query.cursor !== undefined && after === null) {
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.INVALID_CURSOR);
    }
    const rows = await this.repo.list(userId, after, query.limit + 1);
    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return {
      items: page.map(toItem),
      nextCursor:
        rows.length > query.limit && last
          ? encodeNotificationCursor({ at: last.createdAt, id: last.id })
          : null,
    };
  }

  async unreadCount(userId: string): Promise<UnreadCountResponse> {
    return { count: await this.repo.countUnread(userId) };
  }

  /** 404 for a missing id or one of another user. Reading twice is the same answer. */
  async markRead(userId: string, id: string): Promise<void> {
    if (!(await this.repo.markRead(id, userId))) {
      throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
    }
  }

  markAllRead(userId: string): Promise<void> {
    return this.repo.markAllRead(userId);
  }
}

function toItem(row: NotificationRow): NotificationItem {
  const actor = row.actor;
  return {
    id: row.id,
    type: row.type,
    // An onboarded account always has a username; an actor without one has no profile to link to.
    actor:
      actor && actor.username !== null
        ? { id: actor.id, username: actor.username, name: actor.name, image: actor.image }
        : null,
    data: (row.data ?? {}) as Record<string, unknown>,
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
