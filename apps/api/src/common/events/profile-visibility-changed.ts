import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { Visibility } from '@verso/shared';

/** A user changed `profileVisibility` (SPEC 43). Only emitted when the value really changed. */
export const PROFILE_VISIBILITY_CHANGED = 'profile.visibility-changed';

export type ProfileVisibilityChanged = { userId: string; from: Visibility; to: Visibility };

/**
 * Call it after the write has committed. It waits for the listeners. A listener error is logged by
 * the event bus and never fails the write.
 */
export async function emitProfileVisibilityChanged(
  events: EventEmitter2,
  payload: ProfileVisibilityChanged,
): Promise<void> {
  await events.emitAsync(PROFILE_VISIBILITY_CHANGED, payload);
}
