import type { BookStatus, TagColor } from '@verso/shared';
import type { GoodreadsRow } from './goodreads-csv-parser.js';

export type ShelfTarget =
  { kind: 'STATUS'; status: BookStatus } | { kind: 'TAG'; color?: TagColor };
/** Key is `shelfKey(name)`. The user edits entries to override the default. */
export type ShelfMapping = Record<string, ShelfTarget>;
export type ImportTag = { name: string; color: TagColor };
export type ResolvedRow = { status: BookStatus; tags: ImportTag[] };

/** Color of an imported tag when the user picked none. */
export const DEFAULT_IMPORT_TAG_COLOR: TagColor = 'SLATE';

type ShelvesOfRow = Pick<GoodreadsRow, 'exclusiveShelf' | 'shelves'>;
type RowForResolve = ShelvesOfRow & Pick<GoodreadsRow, 'dateRead'>;

const GOODREADS_EXCLUSIVE: Record<string, BookStatus> = {
  read: 'READ',
  'currently-reading': 'READING',
  'to-read': 'WANT_TO_READ',
};

const ABANDONED_SHELVES = new Set(['dnf', 'abandoned', 'did-not-finish']);

/** When custom shelves map to several statuses, the first in this order wins. */
const STATUS_PRIORITY: BookStatus[] = ['ABANDONED', 'READING', 'READ', 'WANT_TO_READ'];

/** Lowercase, trimmed, runs of spaces, underscores or hyphens become one hyphen. */
export function shelfKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '-');
}

/** Turns Goodreads shelves into a Verso status and tags. Pure: no Nest or Prisma. */
export class ShelfMapper {
  /** One entry for every distinct shelf (exclusive or custom) found in the rows. */
  defaultMapping(rows: readonly ShelvesOfRow[]): ShelfMapping {
    const mapping: ShelfMapping = {};
    for (const row of rows) {
      for (const name of [row.exclusiveShelf, ...row.shelves]) {
        const key = shelfKey(name);
        if (key === '' || key in mapping) continue;
        mapping[key] = this.defaultTarget(key);
      }
    }
    return mapping;
  }

  resolve(row: RowForResolve, mapping: ShelfMapping): ResolvedRow {
    const target = (key: string): ShelfTarget => mapping[key] ?? { kind: 'TAG' };
    const tags: ImportTag[] = [];
    const seenTags = new Set<string>();
    const addTag = (name: string): void => {
      const key = shelfKey(name);
      if (key === '' || seenTags.has(key)) return;
      seenTags.add(key);
      const shelf = target(key);
      const color = shelf.kind === 'TAG' ? shelf.color : undefined;
      tags.push({ name: name.trim(), color: color ?? DEFAULT_IMPORT_TAG_COLOR });
    };

    let base: BookStatus | null = null;
    const exclusiveKey = shelfKey(row.exclusiveShelf);
    if (exclusiveKey !== '') {
      const exclusive = target(exclusiveKey);
      if (exclusive.kind === 'STATUS') base = exclusive.status;
      else addTag(row.exclusiveShelf);
    }

    const overrides = new Set<BookStatus>();
    for (const name of row.shelves) {
      const key = shelfKey(name);
      if (key in GOODREADS_EXCLUSIVE) continue;
      const shelf = target(key);
      if (shelf.kind === 'STATUS') overrides.add(shelf.status);
      else addTag(name);
    }

    const override = STATUS_PRIORITY.find((status) => overrides.has(status));
    const status = override ?? base ?? (row.dateRead !== null ? 'READ' : 'WANT_TO_READ');
    return { status, tags };
  }

  /** Goodreads star rating (0-5) to a Verso rating (0-100). 0 means unrated and gives null. */
  ratingToScore(rating: number): number | null {
    if (!Number.isInteger(rating) || rating < 0 || rating > 5) {
      throw new RangeError(`Goodreads rating must be an integer from 0 to 5, got ${rating}`);
    }
    return rating === 0 ? null : rating * 20;
  }

  private defaultTarget(key: string): ShelfTarget {
    const exclusive = GOODREADS_EXCLUSIVE[key];
    if (exclusive) return { kind: 'STATUS', status: exclusive };
    if (ABANDONED_SHELVES.has(key)) return { kind: 'STATUS', status: 'ABANDONED' };
    return { kind: 'TAG' };
  }
}
