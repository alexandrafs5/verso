import type { Locale } from '@verso/shared';

/** What a second source knows about a work (SPEC 63). Every field may be missing. */
export type WorkEnrichment = {
  /** First publication year. */
  year: number | null;
  /** Genre names in English, as the source writes them. */
  genres: string[];
  /** The series the work belongs to. `id` is the source's own id ("Q8337"). */
  series: { id: string; name: string; position: number | null } | null;
  /** Summary in the asked language, with the page it comes from. */
  summary: { text: string; url: string } | null;
};

/** What a second source knows about an author (SPEC 65). Every field may be missing. */
export type AuthorEnrichment = {
  birthYear: number | null;
  deathYear: number | null;
  /** `pageUrl` is where the licence of the picture is. */
  photo: { url: string; pageUrl: string } | null;
  summary: { text: string; url: string } | null;
};

export type SeriesMember = {
  /** Open Library works of this one book. It often has more than one. */
  olWorkKeys: string[];
  /** Number in the series; decimals such as 0.5 happen. */
  position: number | null;
  year: number | null;
};

export type EnrichedSeries = { name: string; members: SeriesMember[] };

/** The source cannot answer a request that has no fallback. */
export class EnrichmentUnavailableError extends Error {}

/**
 * Data that completes the Open Library catalog. Work data is always best effort: an unknown book,
 * a slow source or a failing one gives null or missing fields, never an error.
 */
export interface BookEnrichmentProvider {
  findWork(olWorkKey: string, locale: Locale): Promise<WorkEnrichment | null>;
  findAuthor(olAuthorKey: string, locale: Locale): Promise<AuthorEnrichment | null>;
  /** First publication years by Open Library work key, in one request. Unknown works are absent. */
  findWorkYears(olWorkKeys: readonly string[]): Promise<Map<string, number>>;
  /**
   * The members of a series. Null when the source does not know it. The series page has nothing
   * else to show, so this one throws when the source fails.
   */
  listSeries(seriesId: string): Promise<EnrichedSeries | null>;
}

export const BOOK_ENRICHMENT_PROVIDER = Symbol('BOOK_ENRICHMENT_PROVIDER');
