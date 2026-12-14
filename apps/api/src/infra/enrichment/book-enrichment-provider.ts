import type { Locale } from '@verso/shared';

/** What a second source knows about a work (SPEC 63). Every field may be missing. */
export type WorkEnrichment = {
  /** First publication year. */
  year: number | null;
  /** Genre names in English, as the source writes them. */
  genres: string[];
  /** Summary in the asked language, with the page it comes from. */
  summary: { text: string; url: string } | null;
};

/**
 * Data that completes the Open Library catalog. It is always best effort: an unknown book, a slow
 * source or a failing one gives null or missing fields, never an error.
 */
export interface BookEnrichmentProvider {
  findWork(olWorkKey: string, locale: Locale): Promise<WorkEnrichment | null>;
}

export const BOOK_ENRICHMENT_PROVIDER = Symbol('BOOK_ENRICHMENT_PROVIDER');
