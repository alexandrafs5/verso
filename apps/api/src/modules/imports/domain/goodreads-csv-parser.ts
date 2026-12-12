export type GoodreadsRow = {
  /** 1-based position among the data rows. */
  line: number;
  title: string;
  author: string;
  isbn10: string | null;
  isbn13: string | null;
  /** 0-5 as in the file; 0 means unrated. */
  rating: number;
  exclusiveShelf: string;
  shelves: string[];
  dateRead: string | null;
  dateAdded: string | null;
  readCount: number;
  review: string | null;
  pageCount: number | null;
};

export type GoodreadsRowError = { line: number; code: 'MISSING_TITLE' | 'INVALID_RATING' };

export type GoodreadsParseResult = { rows: GoodreadsRow[]; errors: GoodreadsRowError[] };

const REQUIRED_COLUMNS = ['Title', 'Author', 'Exclusive Shelf'] as const;

/** The file is not a Goodreads export: a required column is missing. */
export class GoodreadsFormatError extends Error {
  constructor(readonly missingColumns: string[]) {
    super(`Missing required Goodreads columns: ${missingColumns.join(', ')}`);
    this.name = 'GoodreadsFormatError';
  }
}

/** RFC 4180 reader: quoted fields, `""` escapes, line breaks inside quotes, CRLF or LF. */
function readRecords(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let inQuotes = false;
  let index = 0;
  const endField = (): void => {
    record.push(field);
    field = '';
  };
  const endRecord = (): void => {
    endField();
    records.push(record);
    record = [];
  };
  while (index < text.length) {
    const char = text.charAt(index);
    if (inQuotes) {
      if (char === '"') {
        if (text.charAt(index + 1) === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      endField();
    } else if (char === '\r') {
      if (text.charAt(index + 1) === '\n') index += 1;
      endRecord();
    } else if (char === '\n') {
      endRecord();
    } else {
      field += char;
    }
    index += 1;
  }
  if (field !== '' || record.length > 0) endRecord();
  return records;
}

/** `="0316769487"` becomes `0316769487`; empty and `=""` become null. */
function unwrapIsbn(raw: string): string | null {
  const match = /^="(.*)"$/.exec(raw.trim());
  const value = (match ? (match[1] ?? '') : raw).trim();
  return value === '' ? null : value;
}

/** `YYYY/MM/DD` (or `YYYY-MM-DD`) to `YYYY-MM-DD`; null when empty or not a real calendar date. */
function parseDate(raw: string): string | null {
  const match = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(raw.trim());
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  const real =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  if (!real) return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseShelves(raw: string): string[] {
  const seen = new Set<string>();
  const shelves: string[] = [];
  for (const part of raw.split(',')) {
    const name = part.trim();
    const key = name.toLowerCase();
    if (name === '' || seen.has(key)) continue;
    seen.add(key);
    shelves.push(name);
  }
  return shelves;
}

function parseWholeNumber(raw: string): number | null {
  return /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : null;
}

/** Parses the CSV that Goodreads exports from "My Books". Pure: no Nest or Prisma. */
export class GoodreadsCsvParser {
  parse(text: string): GoodreadsParseResult {
    const records = readRecords(text.replace(/^\uFEFF/, ''));
    const header = (records[0] ?? []).map((name) => name.trim());
    const missing = REQUIRED_COLUMNS.filter((name) => !header.includes(name));
    if (missing.length > 0) throw new GoodreadsFormatError(missing);

    const rows: GoodreadsRow[] = [];
    const errors: GoodreadsRowError[] = [];
    let line = 0;
    for (const record of records.slice(1)) {
      if (record.every((cell) => cell.trim() === '')) continue;
      line += 1;
      const cell = (name: string): string => {
        const position = header.indexOf(name);
        return position === -1 ? '' : (record[position] ?? '');
      };

      const title = cell('Title').trim();
      if (title === '') {
        errors.push({ line, code: 'MISSING_TITLE' });
        continue;
      }
      const ratingRaw = cell('My Rating').trim();
      const rating = ratingRaw === '' ? 0 : parseWholeNumber(ratingRaw);
      if (rating === null || rating > 5) {
        errors.push({ line, code: 'INVALID_RATING' });
        continue;
      }
      const pages = parseWholeNumber(cell('Number of Pages'));
      const review = cell('My Review');
      rows.push({
        line,
        title,
        author: cell('Author').trim(),
        isbn10: unwrapIsbn(cell('ISBN')),
        isbn13: unwrapIsbn(cell('ISBN13')),
        rating,
        exclusiveShelf: cell('Exclusive Shelf').trim(),
        shelves: parseShelves(cell('Bookshelves')),
        dateRead: parseDate(cell('Date Read')),
        dateAdded: parseDate(cell('Date Added')),
        readCount: parseWholeNumber(cell('Read Count')) ?? 0,
        review: review.trim() === '' ? null : review,
        pageCount: pages !== null && pages >= 1 ? pages : null,
      });
    }
    return { rows, errors };
  }
}
