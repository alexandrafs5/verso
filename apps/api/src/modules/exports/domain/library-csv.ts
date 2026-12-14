import type { BookStatus, ExportBook } from '@verso/shared';
import { localToday } from '../../reading/domain/local-date.js';

const COLUMNS = [
  'Title',
  'Author',
  'Additional Authors',
  'ISBN',
  'ISBN13',
  'My Rating',
  'Publisher',
  'Number of Pages',
  'Year Published',
  'Original Publication Year',
  'Date Read',
  'Date Added',
  'Bookshelves',
  'Exclusive Shelf',
  'My Review',
  'Read Count',
  'Verso Rating',
  'Spoiler',
  'Review Visibility',
  'Archived',
  'Hidden',
] as const;

/** `dnf` is not a Goodreads shelf; Verso's import maps it back to Abandoned. */
const SHELF: Record<BookStatus, string> = {
  READ: 'read',
  READING: 'currently-reading',
  WANT_TO_READ: 'to-read',
  ABANDONED: 'dnf',
};

/** A spreadsheet runs a cell that starts like this as a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;

const escapeCell = (value: string): string =>
  /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;

/** A free-text cell: never a formula. */
const text = (value: string): string => escapeCell(FORMULA_START.test(value) ? `'${value}` : value);

const number = (value: number | null): string => (value === null ? '' : String(value));

/**
 * Goodreads wraps ISBNs as `="..."` so a spreadsheet keeps the leading zeros. That is a formula, and
 * the value comes from the catalog: only ISBN characters may go inside it.
 */
const isbn = (value: string | null): string =>
  escapeCell(`="${value && /^[0-9Xx]+$/.test(value) ? value : ''}"`);

const slashed = (date: string | null): string => date?.replaceAll('-', '/') ?? '';

const yes = (value: boolean): string => (value ? 'yes' : '');

/** 0-100 to 0-5 stars. A rated book never becomes 0, which means unrated. */
const stars = (rating: number | null): string =>
  rating === null ? '0' : String(Math.max(1, Math.round(rating / 20)));

function row(book: ExportBook, timeZone: string): string[] {
  const [author = '', ...others] = book.authors;
  const finished = book.readings.filter((reading) => reading.state === 'FINISHED');
  const lastRead = finished
    .map((reading) => reading.finishedOn)
    .filter((date) => date !== null)
    .sort()
    .at(-1);
  const { review, edition } = book;
  const spoiler = review?.containsSpoilers;
  return [
    text(book.title),
    text(author),
    text(others.join(', ')),
    isbn(edition.isbn10),
    isbn(edition.isbn13),
    stars(book.rating),
    text(edition.publisher ?? ''),
    number(edition.pageCount),
    number(edition.publishYear),
    number(book.firstPublishYear),
    slashed(lastRead ?? null),
    slashed(localToday(timeZone, new Date(book.addedAt))),
    text(book.tags.map((tag) => tag.replaceAll(',', ' ')).join(', ')),
    SHELF[book.status],
    text(review?.body ?? ''),
    String(finished.length),
    number(book.rating),
    spoiler === undefined || spoiler === null ? '' : spoiler ? 'yes' : 'no',
    review?.visibility ?? '',
    yes(book.archivedAt !== null),
    yes(book.hiddenFromProfile),
  ];
}

/** One row per book, Goodreads column names (SPEC 57). RFC 4180, CRLF, UTF-8 BOM. */
export function toLibraryCsv(books: readonly ExportBook[], timeZone: string): string {
  const lines = [COLUMNS.join(','), ...books.map((book) => row(book, timeZone).join(','))];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
