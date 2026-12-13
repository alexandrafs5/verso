import { REVIEW_BODY_MAX } from '@verso/shared';
import { describe, expect, it } from 'vitest';
import type { GoodreadsRow } from './goodreads-csv-parser.js';
import { ImportRowPlanner, MAX_IMPORTED_READINGS } from './import-row-planner.js';
import type { ShelfMapping } from './shelf-mapper.js';

const planner = new ImportRowPlanner();
const TODAY = '2026-12-12';
const mapping: ShelfMapping = {
  read: { kind: 'STATUS', status: 'READ' },
  'to-read': { kind: 'STATUS', status: 'WANT_TO_READ' },
  'currently-reading': { kind: 'STATUS', status: 'READING' },
  dnf: { kind: 'STATUS', status: 'ABANDONED' },
  favorites: { kind: 'TAG' },
};

function row(overrides: Partial<GoodreadsRow> = {}): GoodreadsRow {
  return {
    line: 1,
    title: 'Dune',
    author: 'Frank Herbert',
    isbn10: null,
    isbn13: null,
    rating: 0,
    exclusiveShelf: 'read',
    shelves: [],
    dateRead: null,
    dateAdded: null,
    readCount: 1,
    review: null,
    pageCount: null,
    ...overrides,
  };
}

describe('ImportRowPlanner', () => {
  it('plans one dated reading for a read book', () => {
    const plan = planner.plan(row({ dateRead: '2024-03-01', rating: 4 }), mapping, TODAY);
    expect(plan).toMatchObject({
      status: 'READ',
      readings: [{ finishedOn: '2024-03-01' }],
      rating: 80,
    });
  });

  it('gives readCount readings and dates only the last one', () => {
    const plan = planner.plan(row({ dateRead: '2024-03-01', readCount: 3 }), mapping, TODAY);
    expect(plan.readings).toEqual([
      { finishedOn: null },
      { finishedOn: null },
      { finishedOn: '2024-03-01' },
    ]);
  });

  it('falls back to the date added, then to no date', () => {
    expect(planner.plan(row({ dateAdded: '2023-01-02' }), mapping, TODAY).readings).toEqual([
      { finishedOn: '2023-01-02' },
    ]);
    expect(planner.plan(row(), mapping, TODAY).readings).toEqual([{ finishedOn: null }]);
  });

  it('drops a date after today', () => {
    expect(planner.plan(row({ dateRead: '2027-01-01' }), mapping, TODAY).readings).toEqual([
      { finishedOn: null },
    ]);
  });

  it('keeps at least 1 and at most 20 readings', () => {
    expect(planner.plan(row({ readCount: 0 }), mapping, TODAY).readings).toHaveLength(1);
    expect(planner.plan(row({ readCount: 40 }), mapping, TODAY).readings).toHaveLength(
      MAX_IMPORTED_READINGS,
    );
  });

  it('keeps rating and a trimmed review for an abandoned book, with no readings plan', () => {
    const plan = planner.plan(
      row({ exclusiveShelf: 'dnf', rating: 2, review: '  too slow  ' }),
      mapping,
      TODAY,
    );
    expect(plan).toMatchObject({
      status: 'ABANDONED',
      readings: [],
      rating: 40,
      review: 'too slow',
    });
  });

  it('cuts an over-long review', () => {
    const plan = planner.plan(row({ review: 'a'.repeat(REVIEW_BODY_MAX + 50) }), mapping, TODAY);
    expect(plan.review).toHaveLength(REVIEW_BODY_MAX);
  });

  it('drops rating and review of a book that is not read, and says so', () => {
    const plan = planner.plan(
      row({ exclusiveShelf: 'to-read', rating: 5, review: 'nice' }),
      mapping,
      TODAY,
    );
    expect(plan).toMatchObject({ status: 'WANT_TO_READ', rating: null, review: null });
    expect(plan.notes).toEqual(['RATING_IGNORED']);
  });

  it('says nothing when a book that is not read has no rating', () => {
    const plan = planner.plan(row({ exclusiveShelf: 'currently-reading' }), mapping, TODAY);
    expect(plan).toMatchObject({ status: 'READING', readings: [] });
    expect(plan.notes).toEqual([]);
  });

  it('passes the tags of the mapper through', () => {
    const plan = planner.plan(row({ shelves: ['favorites'] }), mapping, TODAY);
    expect(plan.tags).toEqual([{ name: 'favorites', color: 'SLATE' }]);
  });

  it('plans an unrated, unreviewed read book with no rating and no review', () => {
    expect(planner.plan(row({ review: '   ' }), mapping, TODAY)).toMatchObject({
      rating: null,
      review: null,
    });
  });
});
