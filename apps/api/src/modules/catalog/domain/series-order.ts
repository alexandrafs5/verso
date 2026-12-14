import type { SeriesMember } from '../../../infra/enrichment/book-enrichment-provider.js';

const nullsLast = (a: number | null, b: number | null): number =>
  a === null || b === null ? Number(a === null) - Number(b === null) : a - b;

/** Books of a series in reading order: by number, then the ones without a number by year. */
export function orderSeriesMembers(members: readonly SeriesMember[]): SeriesMember[] {
  return [...members].sort(
    (a, b) => nullsLast(a.position, b.position) || nullsLast(a.year, b.year),
  );
}
