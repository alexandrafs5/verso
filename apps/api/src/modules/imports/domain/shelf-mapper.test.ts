import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GoodreadsCsvParser, type GoodreadsRow } from './goodreads-csv-parser.js';
import { ShelfMapper, shelfKey, type ShelfMapping } from './shelf-mapper.js';

const mapper = new ShelfMapper();
const rows = new GoodreadsCsvParser().parse(
  readFileSync(new URL('./fixtures/goodreads-export.csv', import.meta.url), 'utf8'),
).rows;

const row = (
  exclusiveShelf: string,
  shelves: string[] = [],
  dateRead: string | null = null,
): Pick<GoodreadsRow, 'exclusiveShelf' | 'shelves' | 'dateRead'> => ({
  exclusiveShelf,
  shelves,
  dateRead,
});

const slate = (...names: string[]) => names.map((name) => ({ name, color: 'SLATE' }));

describe('shelfKey', () => {
  it.each([
    ['to-read', 'to-read'],
    ['To Read', 'to-read'],
    ['to_read', 'to-read'],
    ['  Did   Not  Finish ', 'did-not-finish'],
    ['Sci-Fi', 'sci-fi'],
    ['', ''],
  ])('%j becomes %j', (name, key) => {
    expect(shelfKey(name)).toBe(key);
  });
});

describe('ShelfMapper.defaultMapping', () => {
  const mapping = mapper.defaultMapping(rows);

  it('maps the three Goodreads exclusive shelves to statuses', () => {
    expect(mapping['read']).toEqual({ kind: 'STATUS', status: 'READ' });
    expect(mapping['currently-reading']).toEqual({ kind: 'STATUS', status: 'READING' });
    expect(mapping['to-read']).toEqual({ kind: 'STATUS', status: 'WANT_TO_READ' });
  });

  it.each(['dnf', 'abandoned', 'did-not-finish'])('maps %s to ABANDONED', (key) => {
    expect(mapping[key]).toEqual({ kind: 'STATUS', status: 'ABANDONED' });
  });

  it('maps every other shelf to a tag, one entry per key', () => {
    for (const key of ['favorites', 'fantasy', 'sci-fi', 'owned', 'short-stories']) {
      expect(mapping[key]).toEqual({ kind: 'TAG' });
    }
    expect(Object.keys(mapping).sort()).toEqual(
      [
        'abandoned',
        'currently-reading',
        'dnf',
        'did-not-finish',
        'fantasy',
        'favorites',
        'owned',
        'read',
        'sci-fi',
        'short-stories',
        'to-read',
      ].sort(),
    );
  });

  it('matches spelling variants of a dnf shelf', () => {
    const variants = mapper.defaultMapping([
      row('read', ['DNF', 'Did Not Finish', 'did_not_finish']),
    ]);
    expect(Object.keys(variants).sort()).toEqual(['did-not-finish', 'dnf', 'read']);
    expect(variants['dnf']).toEqual({ kind: 'STATUS', status: 'ABANDONED' });
  });

  it('is empty for no rows', () => {
    expect(mapper.defaultMapping([])).toEqual({});
  });
});

describe('ShelfMapper.resolve', () => {
  const mapping = mapper.defaultMapping(rows);

  it('uses the exclusive shelf for the status and custom shelves as tags', () => {
    expect(mapper.resolve(rows[0]!, mapping)).toEqual({
      status: 'READ',
      tags: slate('favorites', 'fantasy'),
    });
  });

  it('never makes a tag out of an exclusive shelf name', () => {
    expect(mapper.resolve(rows[2]!, mapping)).toEqual({ status: 'WANT_TO_READ', tags: [] });
    expect(mapper.resolve(rows[1]!, mapping)).toEqual({ status: 'READING', tags: [] });
  });

  it('lets a dnf shelf override read, with no dnf tag', () => {
    expect(mapper.resolve(rows[3]!, mapping)).toEqual({
      status: 'ABANDONED',
      tags: slate('sci-fi'),
    });
  });

  it('lets Abandoned override to-read and Did Not Finish override read', () => {
    expect(mapper.resolve(rows[8]!, mapping)).toEqual({ status: 'ABANDONED', tags: [] });
    expect(mapper.resolve(rows[9]!, mapping)).toEqual({
      status: 'ABANDONED',
      tags: slate('favorites'),
    });
  });

  it('picks ABANDONED, then READING, then READ, then WANT_TO_READ between overrides', () => {
    const custom: ShelfMapping = {
      ...mapping,
      a: { kind: 'STATUS', status: 'READING' },
      b: { kind: 'STATUS', status: 'ABANDONED' },
      c: { kind: 'STATUS', status: 'READ' },
      d: { kind: 'STATUS', status: 'WANT_TO_READ' },
    };
    expect(mapper.resolve(row('to-read', ['a', 'b']), custom).status).toBe('ABANDONED');
    expect(mapper.resolve(row('to-read', ['c', 'a']), custom).status).toBe('READING');
    expect(mapper.resolve(row('to-read', ['d', 'c']), custom).status).toBe('READ');
    expect(mapper.resolve(row('read', ['d']), custom).status).toBe('WANT_TO_READ');
  });

  it('treats a custom exclusive shelf as a tag and falls back by dateRead', () => {
    expect(mapper.resolve(rows[6]!, mapping)).toEqual({ status: 'READ', tags: slate('owned') });
    expect(mapper.resolve(rows[5]!, mapping)).toEqual({
      status: 'WANT_TO_READ',
      tags: slate('owned'),
    });
  });

  it('keeps tag order (exclusive first, then file order) and drops duplicates', () => {
    const resolved = mapper.resolve(row('Owned', ['b', 'owned', 'A', 'B']), mapping);
    expect(resolved.tags).toEqual(slate('Owned', 'b', 'A'));
  });

  it('treats a shelf missing from the mapping as a tag', () => {
    expect(mapper.resolve(row('read', ['new-shelf']), {})).toEqual({
      status: 'WANT_TO_READ',
      tags: slate('read', 'new-shelf'),
    });
  });

  it('resolves a row with no exclusive shelf by dateRead', () => {
    expect(mapper.resolve(row('', [], '2023-01-01'), mapping)).toEqual({
      status: 'READ',
      tags: [],
    });
    expect(mapper.resolve(row('', []), mapping)).toEqual({ status: 'WANT_TO_READ', tags: [] });
  });

  it('applies user overrides', () => {
    const edited: ShelfMapping = {
      ...mapping,
      favorites: { kind: 'STATUS', status: 'ABANDONED' },
      dnf: { kind: 'TAG' },
    };
    expect(mapper.resolve(rows[0]!, edited)).toEqual({
      status: 'ABANDONED',
      tags: slate('fantasy'),
    });
    expect(mapper.resolve(rows[3]!, edited)).toEqual({
      status: 'READ',
      tags: slate('dnf', 'sci-fi'),
    });
  });

  it('does not change the mapping it is given', () => {
    const before = JSON.stringify(mapping);
    mapper.resolve(rows[3]!, mapping);
    expect(JSON.stringify(mapping)).toBe(before);
  });
});

describe('ShelfMapper.ratingToScore', () => {
  it.each([
    [0, null],
    [1, 20],
    [4, 80],
    [5, 100],
  ])('%d stars is %j', (stars, score) => {
    expect(mapper.ratingToScore(stars)).toBe(score);
  });

  it.each([6, -1, 2.5, Number.NaN])('throws RangeError for %d', (stars) => {
    expect(() => mapper.ratingToScore(stars)).toThrow(RangeError);
  });
});

describe('tag colors', () => {
  it('gives each tag the color of its shelf, else SLATE', () => {
    const resolved = new ShelfMapper().resolve(
      { exclusiveShelf: 'read', shelves: ['cozy', 'owned'], dateRead: null },
      {
        read: { kind: 'STATUS', status: 'READ' },
        cozy: { kind: 'TAG', color: 'WINE' },
        owned: { kind: 'TAG' },
      },
    );
    expect(resolved.tags).toEqual([
      { name: 'cozy', color: 'WINE' },
      { name: 'owned', color: 'SLATE' },
    ]);
  });
});
