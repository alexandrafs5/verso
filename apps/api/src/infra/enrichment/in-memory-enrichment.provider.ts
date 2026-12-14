import type { Locale } from '@verso/shared';
import {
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

  listSeries(seriesId: string): Promise<EnrichedSeries | null> {
    if (this.unavailable) return Promise.reject(new EnrichmentUnavailableError());
    return Promise.resolve(this.series.get(seriesId) ?? null);
  }
}
