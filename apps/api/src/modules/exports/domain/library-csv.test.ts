import type { BookStatus, ExportBook } from '@verso/shared';
import { describe, expect, it } from 'vitest';
import { GoodreadsCsvParser } from '../../imports/domain/goodreads-csv-parser.js';
import { ShelfMapper } from '../../imports/domain/shelf-mapper.js';
import { toLibraryCsv } from './library-csv.js';

const reading = (finishedOn: string | null): ExportBook['readings'][number] => ({
  number: 1,
  state: 'FINISHED',
  startedOn: null,
  finishedOn,
  currentPage: null,
  percentBp: 10000,
  sessions: [],
});

const book = (patch: Partial<ExportBook> = {}): ExportBook => ({
  title: 'Pedro Páramo',
  subtitle: null,
  authors: ['Juan Rulfo'],
  firstPublishYear: 1955,
  edition: {
    isbn10: '0802133908',
    isbn13: '9780802133908',
    publisher: 'Grove',
    publishYear: 1994,
    language: 'en',
    pageCount: 128,
  },
  status: 'READ',
  rating: 90,
  addedAt: '2026-03-04T02:00:00.000Z',
  archivedAt: null,
  hiddenFromProfile: false,
  annotationVisibility: 'INHERIT',
  tags: [],
  review: null,
  readings: [],
  annotations: [],
  ...patch,
});

const parse = (books: ExportBook[], timeZone = 'UTC') =>
  new GoodreadsCsvParser().parse(toLibraryCsv(books, timeZone));

describe('toLibraryCsv', () => {
  it('writes the header only for an empty library', () => {
    const csv = toLibraryCsv([], 'UTC');
    expect(csv.startsWith('\uFEFFTitle,Author,')).toBe(true);
    expect(csv.split('\r\n')).toHaveLength(2);
  });

  it('is read back by the Goodreads parser', () => {
    const { rows, errors } = parse(
      [
        book({
          authors: ['Juan Rulfo', 'Margaret Sayers Peden'],
          tags: ['mexico', 'a, b'],
          review: {
            body: 'Great.\n"Comala", again.',
            visibility: 'PRIVATE',
            containsSpoilers: null,
            createdAt: '2026-03-04T02:00:00.000Z',
            updatedAt: '2026-03-04T02:00:00.000Z',
          },
          readings: [reading('2024-01-02'), reading('2025-06-07'), reading(null)],
        }),
      ],
      'America/Hermosillo',
    );
    expect(errors).toEqual([]);
    expect(rows[0]).toMatchObject({
      title: 'Pedro Páramo',
      author: 'Juan Rulfo',
      isbn10: '0802133908',
      isbn13: '9780802133908',
      rating: 5,
      exclusiveShelf: 'read',
      shelves: ['mexico', 'a  b'],
      dateRead: '2025-06-07',
      // 02:00 UTC is still the day before in Hermosillo.
      dateAdded: '2026-03-03',
      readCount: 3,
      review: 'Great.\n"Comala", again.',
      pageCount: 128,
    });
  });

  it('gives every status back through the shelf mapper', () => {
    const statuses: BookStatus[] = ['READ', 'READING', 'WANT_TO_READ', 'ABANDONED'];
    const { rows } = parse(statuses.map((status) => book({ status })));
    const mapper = new ShelfMapper();
    const mapping = mapper.defaultMapping(rows);
    expect(rows.map((row) => mapper.resolve(row, mapping).status)).toEqual(statuses);
  });

  it('keeps a rated book rated and leaves an unrated one at 0', () => {
    const { rows } = parse([book({ rating: 0 }), book({ rating: 5 }), book({ rating: null })]);
    expect(rows.map((row) => row.rating)).toEqual([1, 1, 0]);
  });

  it('never writes a text cell as a formula', () => {
    const { rows } = parse([
      book({ title: '=HYPERLINK("x")', authors: ['@author'], tags: ['+tag'] }),
      book({ title: '-1' }),
    ]);
    expect(rows.map((row) => row.title)).toEqual(['\'=HYPERLINK("x")', "'-1"]);
    expect(rows[0]).toMatchObject({ author: "'@author", shelves: ["'+tag"] });
  });

  it('puts only ISBN characters inside the ISBN formula', () => {
    const { rows } = parse([
      book({ edition: { ...book().edition, isbn10: '"&cmd', isbn13: '080213390X' } }),
    ]);
    expect(rows[0]).toMatchObject({ isbn10: null, isbn13: '080213390X' });
  });

  it('marks archived and hidden books', () => {
    const csv = toLibraryCsv(
      [book({ archivedAt: '2026-01-01T00:00:00.000Z', hiddenFromProfile: true })],
      'UTC',
    );
    expect(csv.trimEnd().endsWith(',yes,yes')).toBe(true);
  });
});
