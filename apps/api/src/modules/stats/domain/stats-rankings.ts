import { STATS_AUTHOR_COVERS, STATS_TOP_AUTHORS, STATS_TOP_GENRES } from '@verso/shared';
import { daysBetween } from '../../reading/domain/local-date.js';
import type { LocalDate } from '../../reading/domain/reading-lifecycle.js';

/** One finished reading in the range, with what its book contributes to the stats. */
export type FinishedReading = {
  userBookId: string;
  workId: string;
  title: string;
  coverUrl: string | null;
  pageCount: number | null;
  rating: number | null;
  archived: boolean;
  startedOn: LocalDate | null;
  finishedOn: LocalDate | null;
};

export type WorkGenreRow = { workId: string; slug: string; name: string };
export type WorkAuthorRow = { workId: string; authorId: string; name: string };

/** Latest finish first, no date last; then title, then id: the order every tie follows. */
function byRecency(a: FinishedReading, b: FinishedReading): number {
  return (
    (b.finishedOn ?? '').localeCompare(a.finishedOn ?? '') ||
    a.title.localeCompare(b.title) ||
    a.userBookId.localeCompare(b.userBookId)
  );
}

/** Finished readings per key, for the rows that link a work to a genre or an author. */
function countBy<T extends { workId: string }>(
  readings: readonly FinishedReading[],
  rows: readonly T[],
  keyOf: (row: T) => string,
): { row: T; readings: FinishedReading[] }[] {
  const groups = new Map<string, { row: T; works: Set<string> }>();
  for (const row of rows) {
    const group = groups.get(keyOf(row)) ?? { row, works: new Set<string>() };
    group.works.add(row.workId);
    groups.set(keyOf(row), group);
  }
  return [...groups.values()]
    .map(({ row, works }) => ({ row, readings: readings.filter((r) => works.has(r.workId)) }))
    .filter((group) => group.readings.length > 0);
}

export function topGenres(
  readings: readonly FinishedReading[],
  rows: readonly WorkGenreRow[],
): { slug: string; name: string; books: number }[] {
  return countBy(readings, rows, (row) => row.slug)
    .map(({ row, readings: finished }) => ({
      slug: row.slug,
      name: row.name,
      books: finished.length,
    }))
    .sort((a, b) => b.books - a.books || a.name.localeCompare(b.name))
    .slice(0, STATS_TOP_GENRES);
}

export function topAuthors(
  readings: readonly FinishedReading[],
  rows: readonly WorkAuthorRow[],
): { ref: string; name: string; books: number; coverUrls: string[] }[] {
  return countBy(readings, rows, (row) => row.authorId)
    .map(({ row, readings: finished }) => ({
      ref: row.authorId,
      name: row.name,
      books: finished.length,
      coverUrls: [
        ...new Set([...finished].sort(byRecency).flatMap((r) => (r.coverUrl ? [r.coverUrl] : []))),
      ].slice(0, STATS_AUTHOR_COVERS),
    }))
    .sort((a, b) => b.books - a.books || a.name.localeCompare(b.name) || a.ref.localeCompare(b.ref))
    .slice(0, STATS_TOP_AUTHORS);
}

/** The reading with the highest score; readings with a null score are skipped. */
function best(
  readings: readonly FinishedReading[],
  score: (reading: FinishedReading) => number | null,
): { reading: FinishedReading; score: number } | null {
  const scored = readings.flatMap((reading) => {
    const value = score(reading);
    return value === null ? [] : [{ reading, score: value }];
  });
  scored.sort((a, b) => b.score - a.score || byRecency(a.reading, b.reading));
  return scored[0] ?? null;
}

const recordBook = (reading: FinishedReading) => ({
  userBookId: reading.archived ? null : reading.userBookId,
  title: reading.title,
  coverUrl: reading.coverUrl,
});

/** Days of a read, both ends counted; 0 without both dates. */
const readingDays = ({ startedOn, finishedOn }: FinishedReading): number =>
  startedOn && finishedOn && finishedOn >= startedOn ? daysBetween(startedOn, finishedOn) + 1 : 0;

export function records(readings: readonly FinishedReading[]) {
  const longest = best(readings, (r) => r.pageCount);
  const fastest = best(readings, (r) => {
    const days = readingDays(r);
    return days > 0 && r.pageCount !== null ? r.pageCount / days : null;
  });
  const rated = best(readings, (r) => r.rating);
  return {
    longestBook: longest && { ...recordBook(longest.reading), pageCount: longest.score },
    fastestRead: fastest && {
      ...recordBook(fastest.reading),
      pagesPerDay: Math.round(fastest.score),
      days: readingDays(fastest.reading),
    },
    highestRated: rated && { ...recordBook(rated.reading), rating: rated.score },
  };
}

/**
 * The books behind the number of a genre or an author: one row per book, with the finished reads
 * of the period, so the reads add up to that number (SPEC 38).
 */
export function booksBehind(
  readings: readonly FinishedReading[],
  workIds: ReadonlySet<string>,
  authors: readonly WorkAuthorRow[],
) {
  const books = new Map<string, { latest: FinishedReading; reads: number }>();
  for (const reading of readings.filter((r) => workIds.has(r.workId)).sort(byRecency)) {
    const book = books.get(reading.userBookId);
    if (book) book.reads += 1;
    else books.set(reading.userBookId, { latest: reading, reads: 1 });
  }
  return [...books.values()].map(({ latest, reads }) => ({
    userBookId: latest.archived ? null : latest.userBookId,
    title: latest.title,
    authors: authors.filter((a) => a.workId === latest.workId).map((a) => a.name),
    coverUrl: latest.coverUrl,
    finishedOn: latest.finishedOn,
    reads,
  }));
}
