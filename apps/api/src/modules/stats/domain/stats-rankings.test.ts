import { describe, expect, it } from 'vitest';
import { type FinishedReading, records, topAuthors, topGenres } from './stats-rankings.js';

const reading = (id: string, patch: Partial<FinishedReading> = {}): FinishedReading => ({
  userBookId: id,
  workId: `work-${id}`,
  title: `Title ${id}`,
  coverUrl: `cover-${id}`,
  pageCount: 100,
  rating: null,
  archived: false,
  startedOn: null,
  finishedOn: null,
  ...patch,
});

describe('topGenres', () => {
  it('counts finished readings, rereads included, and orders by count then name', () => {
    const readings = [reading('a'), reading('a'), reading('b')];
    expect(
      topGenres(readings, [
        { workId: 'work-a', slug: 'poetry', name: 'Poetry' },
        { workId: 'work-a', slug: 'fiction', name: 'Fiction' },
        { workId: 'work-b', slug: 'drama', name: 'Drama' },
      ]),
    ).toEqual([
      { slug: 'fiction', name: 'Fiction', books: 2 },
      { slug: 'poetry', name: 'Poetry', books: 2 },
      { slug: 'drama', name: 'Drama', books: 1 },
    ]);
  });

  it('keeps 8 genres', () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({
      workId: 'work-a',
      slug: `g${i}`,
      name: `G${i}`,
    }));
    expect(topGenres([reading('a')], rows)).toHaveLength(8);
  });
});

describe('topAuthors', () => {
  it('gives up to 3 distinct covers, latest finish first', () => {
    const ids = ['a', 'b', 'c', 'd'];
    const readings = ids.map((id, i) => reading(id, { finishedOn: `2026-01-0${i + 1}` }));
    const rows = ids.map((id) => ({ workId: `work-${id}`, authorId: 'x', name: 'Author' }));
    expect(topAuthors(readings, rows)).toEqual([
      { ref: 'x', name: 'Author', books: 4, coverUrls: ['cover-d', 'cover-c', 'cover-b'] },
    ]);
  });
});

describe('records', () => {
  it('is empty without finished readings', () => {
    expect(records([])).toEqual({ longestBook: null, fastestRead: null, highestRated: null });
  });

  it('picks the longest, fastest and highest rated', () => {
    const result = records([
      reading('a', { pageCount: 900, startedOn: '2026-01-01', finishedOn: '2026-01-30' }),
      reading('b', { pageCount: 200, startedOn: '2026-02-01', finishedOn: '2026-02-02' }),
      reading('c', { pageCount: null, rating: 90 }),
    ]);
    expect(result.longestBook).toMatchObject({ userBookId: 'a', pageCount: 900 });
    expect(result.fastestRead).toMatchObject({ userBookId: 'b', pagesPerDay: 100, days: 2 });
    expect(result.highestRated).toMatchObject({ userBookId: 'c', rating: 90 });
  });

  it('breaks ties by latest finish, and hides the link of an archived book', () => {
    const result = records([
      reading('a', { rating: 80, finishedOn: null }),
      reading('b', { rating: 80, finishedOn: '2026-03-01', archived: true }),
    ]);
    expect(result.highestRated).toMatchObject({ userBookId: null, title: 'Title b' });
  });
});
