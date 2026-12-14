import type { ReadingState } from '@verso/shared';

/**
 * What a reader may add to a book. It follows the reading history, not the current status, so a
 * reread keeps what the first read earned. Only creation is gated: what already exists can always
 * be read, edited and deleted.
 */
export function bookPermissions(readings: readonly { state: ReadingState }[]) {
  return {
    /** Highlights, bookmarks and notes: the book has been started. */
    canAnnotate: readings.length > 0,
    /** Rating and review: a read-through was finished or abandoned. */
    canReview: readings.some((reading) => reading.state !== 'IN_PROGRESS'),
  };
}
