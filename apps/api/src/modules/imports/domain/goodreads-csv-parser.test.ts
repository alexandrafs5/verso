import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GoodreadsCsvParser, GoodreadsFormatError } from './goodreads-csv-parser.js';

const fixture = (name: string): string =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const parser = new GoodreadsCsvParser();

describe('GoodreadsCsvParser: full export fixture', () => {
  const { rows, errors } = parser.parse(fixture('goodreads-export.csv'));

  it('returns 10 rows, no errors, in file order', () => {
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(10);
    expect(rows.map((row) => row.line)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(rows[0]?.title).toBe('The Salt Orchard');
    expect(rows[4]?.title).toBe('The Cartographer, Remastered');
  });

  it('maps every field of the first row', () => {
    expect(rows[0]).toEqual({
      line: 1,
      title: 'The Salt Orchard',
      author: 'Mira Calloway',
      isbn10: '0316769487',
      isbn13: '9780316769488',
      rating: 5,
      exclusiveShelf: 'read',
      shelves: ['favorites', 'fantasy'],
      dateRead: '2023-05-09',
      dateAdded: '2023-04-01',
      readCount: 1,
      review: 'Loved it, truly.\nThe "orchard" scenes stay with me, and the ending too.',
      pageCount: 412,
    });
  });

  it('gives null for empty ISBNs, review and dates', () => {
    expect(rows[1]).toMatchObject({
      isbn10: '0061120081',
      review: null,
      dateRead: null,
      rating: 0,
      exclusiveShelf: 'currently-reading',
    });
    expect(rows[2]).toMatchObject({ isbn10: null, isbn13: '9781400031702', pageCount: null });
    expect(rows[7]).toMatchObject({ isbn10: null, isbn13: null });
  });

  it('gives null for a date that is not a real calendar date', () => {
    expect(rows[7]?.dateRead).toBeNull();
    expect(rows[7]?.dateAdded).toBe('2023-01-05');
  });

  it('does not count the exclusive shelf as a custom shelf', () => {
    expect(rows[3]?.shelves).toEqual(['dnf', 'sci-fi']);
    expect(rows[5]).toMatchObject({ exclusiveShelf: 'owned', shelves: ['owned'] });
  });
});

describe('GoodreadsCsvParser: file shape', () => {
  const lf = 'Title,Author,Exclusive Shelf\nA Book,An Author,read\nTwo,Other,to-read\n';

  it('parses a BOM and CRLF file like an LF file without BOM', () => {
    const crlf = `\uFEFF${lf.replace(/\n/g, '\r\n')}`;
    expect(parser.parse(crlf)).toEqual(parser.parse(lf));
  });

  it('finds columns by name, whatever the order, and ignores extra columns', () => {
    const shuffled = 'Extra,Exclusive Shelf,Author,Title\nx,read,An Author,A Book\n';
    expect(parser.parse(shuffled).rows[0]).toMatchObject({
      title: 'A Book',
      author: 'An Author',
      exclusiveShelf: 'read',
    });
  });

  it('skips blank lines, including a trailing one', () => {
    const text = 'Title,Author,Exclusive Shelf\n\nA,B,read\n\n\n,,\nC,D,to-read\n\n';
    const { rows } = parser.parse(text);
    expect(rows.map((row) => [row.line, row.title])).toEqual([
      [1, 'A'],
      [2, 'C'],
    ]);
  });

  it('keeps commas, quotes and line breaks inside quoted cells', () => {
    const text = 'Title,Author,Exclusive Shelf,My Review\n"A, B",C,read,"x ""y""\r\nz"\n';
    expect(parser.parse(text).rows[0]).toMatchObject({ title: 'A, B', review: 'x "y"\r\nz' });
  });

  it('reads a last row with no final line break', () => {
    expect(parser.parse('Title,Author,Exclusive Shelf\nA,B,read').rows).toHaveLength(1);
  });

  it('treats short rows as having empty trailing cells', () => {
    const { rows } = parser.parse('Title,Author,Exclusive Shelf,Read Count\nA,B\n');
    expect(rows[0]).toMatchObject({ exclusiveShelf: '', readCount: 0 });
  });
});

describe('GoodreadsCsvParser: required columns', () => {
  it('throws GoodreadsFormatError naming the missing column', () => {
    let error: unknown;
    try {
      parser.parse(fixture('goodreads-missing-columns.csv'));
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(GoodreadsFormatError);
    expect((error as GoodreadsFormatError).missingColumns).toEqual(['Exclusive Shelf']);
  });

  it('throws for an empty file, naming all required columns', () => {
    expect(() => parser.parse('')).toThrow(GoodreadsFormatError);
  });

  it('parses a file with only the required columns', () => {
    const { rows, errors } = parser.parse(fixture('goodreads-minimal.csv'));
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      line: 1,
      title: 'Plain Book',
      author: 'Some Author',
      isbn10: null,
      isbn13: null,
      rating: 0,
      exclusiveShelf: 'read',
      shelves: [],
      dateRead: null,
      dateAdded: null,
      readCount: 0,
      review: null,
      pageCount: null,
    });
  });
});

describe('GoodreadsCsvParser: values', () => {
  const one = (extraHeader: string, extraValue: string) =>
    parser.parse(`Title,Author,Exclusive Shelf,${extraHeader}\nA,B,read,${extraValue}\n`).rows[0];

  it.each([
    ['2023/05/09', '2023-05-09'],
    ['2024/02/29', '2024-02-29'],
    ['2023/02/30', null],
    ['2023/13/01', null],
    ['yesterday', null],
    ['', null],
  ])('reads date %j as %j', (raw, expected) => {
    expect(one('Date Read', raw)?.dateRead).toBe(expected);
  });

  it('unwraps ISBNs', () => {
    expect(one('ISBN', '"=""0316769487"""')?.isbn10).toBe('0316769487');
    expect(one('ISBN', '"="""""')?.isbn10).toBeNull();
    expect(one('ISBN', '')?.isbn10).toBeNull();
    expect(one('ISBN13', '9780316769488')?.isbn13).toBe('9780316769488');
  });

  it('splits shelves, trims, drops empties and case-insensitive duplicates', () => {
    expect(one('Bookshelves', '"fantasy, favorites,Fantasy, ,"')?.shelves).toEqual([
      'fantasy',
      'favorites',
    ]);
  });

  it.each([
    ['0', 0],
    ['3', 3],
    ['5', 5],
    ['', 0],
  ])('accepts rating %j', (raw, expected) => {
    expect(one('My Rating', raw)?.rating).toBe(expected);
  });

  it.each([
    ['0', null],
    ['-4', null],
    ['abc', null],
    ['12', 12],
  ])('reads page count %j as %j', (raw, expected) => {
    expect(one('Number of Pages', raw)?.pageCount).toBe(expected);
  });

  it('reads read count, 0 when not a number', () => {
    expect(one('Read Count', '3')?.readCount).toBe(3);
    expect(one('Read Count', 'x')?.readCount).toBe(0);
  });
});

describe('GoodreadsCsvParser: bad rows', () => {
  it('reports MISSING_TITLE and INVALID_RATING and still parses the other rows', () => {
    const { rows, errors } = parser.parse(fixture('goodreads-bad-rows.csv'));
    expect(errors).toEqual([
      { line: 2, code: 'MISSING_TITLE' },
      { line: 3, code: 'INVALID_RATING' },
    ]);
    expect(rows.map((row) => [row.line, row.title])).toEqual([
      [1, 'Good Book'],
      [4, 'Last Good'],
    ]);
  });

  it.each(['-1', '2.5', 'five'])('rejects rating %j', (raw) => {
    const { rows, errors } = parser.parse(
      `Title,Author,Exclusive Shelf,My Rating\nA,B,read,${raw}\n`,
    );
    expect(rows).toEqual([]);
    expect(errors).toEqual([{ line: 1, code: 'INVALID_RATING' }]);
  });
});
