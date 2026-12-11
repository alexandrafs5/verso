import type { EventEmitter2 } from '@nestjs/event-emitter';

/** A follow row was created: someone follows a public profile (SPEC 42). */
export const FOLLOW_CREATED = 'follow.created';
export type FollowCreated = { followerId: string; followingId: string };

/** A follow request row was created: someone asked to follow a private profile (SPEC 42). */
export const FOLLOW_REQUESTED = 'follow.requested';
export type FollowRequested = { requesterId: string; targetId: string };

/**
 * Call it after the write has committed. A listener error is logged by the event bus and never
 * fails the write.
 */
export async function emitFollowCreated(events: EventEmitter2, payload: FollowCreated): Promise<void> {
  await events.emitAsync(FOLLOW_CREATED, payload);
}

export async function emitFollowRequested(
  events: EventEmitter2,
  payload: FollowRequested,
): Promise<void> {
  await events.emitAsync(FOLLOW_REQUESTED, payload);
}
