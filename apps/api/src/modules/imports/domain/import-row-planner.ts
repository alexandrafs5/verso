import type { BookStatus } from '@verso/shared';
import { REVIEW_BODY_MAX } from '@verso/shared';
import type { GoodreadsRow } from './goodreads-csv-parser.js';
import { type ImportTag, type ShelfMapping, ShelfMapper } from './shelf-mapper.js';

export type ImportPlan = {
  status: BookStatus;
  /** READ only, oldest first. The last one carries the date; earlier ones have none. */
  readings: Array<{ finishedOn: string | null }>;
  /** 0-100, only for READ and ABANDONED. */
  rating: number | null;
  /** Only for READ and ABANDONED. Saved private. */
  review: string | null;
  tags: ImportTag[];
  notes: Array<'RATING_IGNORED'>;
};

export const MAX_IMPORTED_READINGS = 20;

const CAN_REVIEW = new Set<BookStatus>(['READ', 'ABANDONED']);

/** What a Goodreads row becomes in the library (SPEC 55). Pure: no Nest or Prisma. */
export class ImportRowPlanner {
  private readonly mapper = new ShelfMapper();

  /** `today` is `YYYY-MM-DD` in the user's time zone. */
  plan(row: GoodreadsRow, mapping: ShelfMapping, today: string): ImportPlan {
    const { status, tags } = this.mapper.resolve(row, mapping);
    const rating = this.mapper.ratingToScore(row.rating);
    const review = row.review?.trim() ? row.review.trim().slice(0, REVIEW_BODY_MAX) : null;
    const canReview = CAN_REVIEW.has(status);
    const notes: ImportPlan['notes'] = [];
    if (!canReview && rating !== null) {
      notes.push('RATING_IGNORED');
    }
    return {
      status,
      readings: status === 'READ' ? this.readings(row, today) : [],
      rating: canReview ? rating : null,
      review: canReview ? review : null,
      tags,
      notes,
    };
  }

  private readings(row: GoodreadsRow, today: string): Array<{ finishedOn: string | null }> {
    const count = Math.min(Math.max(row.readCount, 1), MAX_IMPORTED_READINGS);
    const date = row.dateRead ?? row.dateAdded;
    const finishedOn = date !== null && date <= today ? date : null;
    return Array.from({ length: count }, (_, index) => ({
      finishedOn: index === count - 1 ? finishedOn : null,
    }));
  }
}
