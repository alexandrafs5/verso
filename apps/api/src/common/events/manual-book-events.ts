import type { EventEmitter2 } from '@nestjs/event-emitter';

/** An admin approved a manual book: it is public now (SPEC 52). `creatorId` is null when the creator is gone. */
export const MANUAL_BOOK_APPROVED = 'manual-book.approved';
export type ManualBookApproved = { workId: string; title: string; creatorId: string | null };

/**
 * Call it after the approve update has committed. A listener error is logged by the event bus and
 * never fails the approve.
 */
export async function emitManualBookApproved(
  events: EventEmitter2,
  payload: ManualBookApproved,
): Promise<void> {
  await events.emitAsync(MANUAL_BOOK_APPROVED, payload);
}
