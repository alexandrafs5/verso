import type { EventEmitter2 } from '@nestjs/event-emitter';

/** A follow row was created: someone follows a public profile (SPEC 42). */
export const FOLLOW_CREATED = 'follow.created';
export type FollowCreated = { followerId: string; followingId: string };

/** A follow request row was created: someone asked to follow a private profile (SPEC 42). */
export const FOLLOW_REQUESTED = 'follow.requested';
export type FollowRequested = { requesterId: string; targetId: string; requestId: string };

/**
 * Call it after the write has committed. A listener error is logged by the event bus and never
 * fails the write.
 */
export async function emitFollowCreated(
  events: EventEmitter2,
  payload: FollowCreated,
): Promise<void> {
  await events.emitAsync(FOLLOW_CREATED, payload);
}

export async function emitFollowRequested(
  events: EventEmitter2,
  payload: FollowRequested,
): Promise<void> {
  await events.emitAsync(FOLLOW_REQUESTED, payload);
}

/** A follow request became a follow: the owner accepted it, or the profile turned public (SPEC 43). */
export const FOLLOW_ACCEPTED = 'follow.accepted';
export type FollowAccepted = { followerId: string; followingId: string };

/** The owner removed a follower (SPEC 43). */
export const FOLLOW_REMOVED = 'follow.removed';
export type FollowRemoved = { followerId: string; followingId: string };

export async function emitFollowAccepted(
  events: EventEmitter2,
  payload: FollowAccepted,
): Promise<void> {
  await events.emitAsync(FOLLOW_ACCEPTED, payload);
}

export async function emitFollowRemoved(
  events: EventEmitter2,
  payload: FollowRemoved,
): Promise<void> {
  await events.emitAsync(FOLLOW_REMOVED, payload);
}

/** The owner declined a request (SPEC 48). */
export const FOLLOW_REQUEST_DECLINED = 'follow.request-declined';
export type FollowRequestDeclined = { requesterId: string; targetId: string };

/** The requester cancelled a pending request (SPEC 48). */
export const FOLLOW_REQUEST_CANCELLED = 'follow.request-cancelled';
export type FollowRequestCancelled = { requesterId: string; targetId: string };

export async function emitFollowRequestDeclined(
  events: EventEmitter2,
  payload: FollowRequestDeclined,
): Promise<void> {
  await events.emitAsync(FOLLOW_REQUEST_DECLINED, payload);
}

export async function emitFollowRequestCancelled(
  events: EventEmitter2,
  payload: FollowRequestCancelled,
): Promise<void> {
  await events.emitAsync(FOLLOW_REQUEST_CANCELLED, payload);
}
