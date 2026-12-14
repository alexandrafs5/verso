import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GoodreadsCsvParser } from './goodreads-csv-parser.js';
import { ShelfDetector } from './shelf-detector.js';

const detector = new ShelfDetector();
const rows = new GoodreadsCsvParser().parse(
  readFileSync(new URL('./fixtures/goodreads-export.csv', import.meta.url), 'utf8'),
).rows;

describe('ShelfDetector.detect', () => {
  it('counts a shelf once per row and flags exclusive shelves', () => {
    const shelves = detector.detect([
      { exclusiveShelf: 'read', shelves: ['Fantasy', 'fantasy', 'read'] },
      { exclusiveShelf: 'to-read', shelves: ['fantasy', 'To Read'] },
    ]);
    expect(shelves).toEqual([
      { key: 'read', name: 'read', count: 1, exclusive: true },
      { key: 'fantasy', name: 'Fantasy', count: 2, exclusive: false },
      { key: 'to-read', name: 'to-read', count: 1, exclusive: true },
    ]);
  });

  it('keeps first-seen order and the first spelling', () => {
    const shelves = detector.detect([
      { exclusiveShelf: 'read', shelves: ['Sci Fi'] },
      { exclusiveShelf: 'read', shelves: ['sci-fi'] },
    ]);
    expect(shelves.map((shelf) => [shelf.key, shelf.name, shelf.count])).toEqual([
      ['read', 'read', 2],
      ['sci-fi', 'Sci Fi', 2],
    ]);
  });

  it('skips empty shelf names and returns nothing for no rows', () => {
    expect(detector.detect([])).toEqual([]);
    expect(detector.detect([{ exclusiveShelf: '', shelves: [] }])).toEqual([]);
  });

  it('covers every shelf of the 10-row fixture', () => {
    const shelves = detector.detect(rows);
    const keys = shelves.map((shelf) => shelf.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toEqual(expect.arrayContaining(['read', 'currently-reading', 'to-read', 'dnf']));
    expect(shelves.find((shelf) => shelf.key === 'read')?.exclusive).toBe(true);
    expect(shelves.find((shelf) => shelf.key === 'dnf')?.exclusive).toBe(false);
  });
});

describe('ShelfDetector.defaultMapping', () => {
  it('equals the mapper default for the same rows', () => {
    const mapping = detector.defaultMapping(detector.detect(rows));
    expect(mapping['read']).toEqual({ kind: 'STATUS', status: 'READ' });
    expect(mapping['dnf']).toEqual({ kind: 'STATUS', status: 'ABANDONED' });
    expect(Object.keys(mapping).sort()).toEqual(
      detector
        .detect(rows)
        .map((s) => s.key)
        .sort(),
    );
  });
});
