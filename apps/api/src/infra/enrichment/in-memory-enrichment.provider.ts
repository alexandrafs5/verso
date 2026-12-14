import type { Locale } from '@verso/shared';
import {
  type AuthorEnrichment,
  type BookEnrichmentProvider,
  type EnrichedSeries,
  EnrichmentUnavailableError,
  type WorkEnrichment,
} from './book-enrichment-provider.js';

/** Fake for tests. Unknown works give null. */
export class InMemoryEnrichmentProvider implements BookEnrichmentProvider {
  /** Keyed by `<olWorkKey>:<locale>`. */
  readonly works = new Map<string, WorkEnrichment>();

  readonly series = new Map<string, EnrichedSeries>();
  /** Keyed by `<olAuthorKey>:<locale>`. */
  readonly authors = new Map<string, AuthorEnrichment>();
  readonly workYears = new Map<string, number>();
  /** When true, series reads fail as if the source were down. */
  unavailable = false;

  addWork(olWorkKey: string, locale: Locale, work: Partial<WorkEnrichment>): this {
    this.works.set(`${olWorkKey}:${locale}`, {
      year: null,
      genres: [],
      series: null,
      summary: null,
      ...work,
    });
    return this;
  }

  findWork(olWorkKey: string, locale: Locale): Promise<WorkEnrichment | null> {
    return Promise.resolve(this.works.get(`${olWorkKey}:${locale}`) ?? null);
  }

  addAuthor(olAuthorKey: string, locale: Locale, author: Partial<AuthorEnrichment>): this {
    this.authors.set(`${olAuthorKey}:${locale}`, {
      birthYear: null,
      deathYear: null,
      photo: null,
      summary: null,
      ...author,
    });
    return this;
  }

  findAuthor(olAuthorKey: string, locale: Locale): Promise<AuthorEnrichment | null> {
    return Promise.resolve(this.authors.get(`${olAuthorKey}:${locale}`) ?? null);
  }

  findWorkYears(olWorkKeys: readonly string[]): Promise<Map<string, number>> {
    return Promise.resolve(
      new Map(
        olWorkKeys.flatMap((key) => {
          const year = this.workYears.get(key);
          return year === undefined ? [] : [[key, year] as const];
        }),
      ),
    );
  }

  listSeries(seriesId: string): Promise<EnrichedSeries | null> {
    if (this.unavailable) return Promise.reject(new EnrichmentUnavailableError());
    return Promise.resolve(this.series.get(seriesId) ?? null);
  }
}
