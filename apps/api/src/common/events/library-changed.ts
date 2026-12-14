import type { EventEmitter2 } from '@nestjs/event-emitter';

/**
 * Something a user's stats are built from changed (SPEC 36): their books, readings, sessions,
 * rating, edition or yearly goal.
 */
export const LIBRARY_CHANGED = 'library.changed';

export type LibraryChanged = { userId: string };

/**
 * Call it after the write has committed. It waits for the listeners, so the next read is fresh.
 * A listener error is logged by the event bus and never fails the write.
 */
export async function emitLibraryChanged(events: EventEmitter2, userId: string): Promise<void> {
  await events.emitAsync(LIBRARY_CHANGED, { userId } satisfies LibraryChanged);
}
