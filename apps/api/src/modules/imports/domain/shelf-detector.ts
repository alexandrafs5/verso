import type { DetectedShelf } from '@verso/shared';
import type { GoodreadsRow } from './goodreads-csv-parser.js';
import { ShelfMapper, shelfKey, type ShelfMapping } from './shelf-mapper.js';

type ShelvesOfRow = Pick<GoodreadsRow, 'exclusiveShelf' | 'shelves'>;

/** Lists the shelves found in a parsed Goodreads file (SPEC 54). Pure: no Nest or Prisma. */
export class ShelfDetector {
  constructor(private readonly mapper: ShelfMapper = new ShelfMapper()) {}

  /**
   * One entry per distinct `shelfKey`, in first-seen order. `name` is the first spelling,
   * `count` the rows that carry the key (once per row), `exclusive` true when any row has it
   * as its Exclusive Shelf.
   */
  detect(rows: readonly ShelvesOfRow[]): DetectedShelf[] {
    const found = new Map<string, DetectedShelf>();
    for (const row of rows) {
      const seen = new Set<string>();
      const add = (name: string, exclusive: boolean): void => {
        const key = shelfKey(name);
        if (key === '') return;
        let shelf = found.get(key);
        if (!shelf) {
          shelf = { key, name: name.trim(), count: 0, exclusive: false };
          found.set(key, shelf);
        }
        if (!seen.has(key)) {
          seen.add(key);
          shelf.count += 1;
        }
        if (exclusive) shelf.exclusive = true;
      };
      add(row.exclusiveShelf, true);
      for (const name of row.shelves) add(name, false);
    }
    return [...found.values()];
  }

  /** The default mapping of detected shelves, from the shelf names alone. */
  defaultMapping(shelves: readonly DetectedShelf[]): ShelfMapping {
    return this.mapper.defaultMapping(
      shelves.map((shelf) => ({ exclusiveShelf: shelf.name, shelves: [] })),
    );
  }
}
