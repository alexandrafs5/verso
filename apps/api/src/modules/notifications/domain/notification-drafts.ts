import type { NotificationType } from '@verso/shared';

/** What a notification row will hold, before it gets an id. Pure: no Nest or Prisma (SPEC 48). */
export type NotificationDraft = {
  userId: string;
  type: NotificationType;
  actorId: string | null;
  data: Record<string, unknown>;
};

/** Someone asked to follow `targetId`. */
export function followRequestDraft(e: {
  requesterId: string;
  targetId: string;
  requestId: string;
}): NotificationDraft | null {
  return notSelf({
    userId: e.targetId,
    type: 'FOLLOW_REQUEST',
    actorId: e.requesterId,
    data: { requestId: e.requestId },
  });
}

/** Someone followed `followingId`. */
export function newFollowerDraft(e: {
  followerId: string;
  followingId: string;
}): NotificationDraft | null {
  return notSelf({
    userId: e.followingId,
    type: 'NEW_FOLLOWER',
    actorId: e.followerId,
    data: {},
  });
}

/** `followingId` accepted the request of `followerId`. */
export function followAcceptedDraft(e: {
  followerId: string;
  followingId: string;
}): NotificationDraft | null {
  return notSelf({
    userId: e.followerId,
    type: 'FOLLOW_ACCEPTED',
    actorId: e.followingId,
    data: {},
  });
}

/** An admin approved the manual book `workId`; its creator is told. A deleted creator gets nothing. */
export function manualBookApprovedDraft(e: {
  workId: string;
  title: string;
  creatorId: string | null;
}): NotificationDraft | null {
  if (e.creatorId === null) return null;
  return {
    userId: e.creatorId,
    type: 'MANUAL_BOOK_APPROVED',
    actorId: null,
    data: { workId: e.workId, title: e.title },
  };
}

/** No notification for yourself. */
function notSelf(draft: NotificationDraft): NotificationDraft | null {
  return draft.actorId !== null && draft.actorId === draft.userId ? null : draft;
}
