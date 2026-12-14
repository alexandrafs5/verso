import type { Locale } from '@verso/shared';
import type { BookEnrichmentProvider, WorkEnrichment } from './book-enrichment-provider.js';

/** Fake for tests. Unknown works give null. */
export class InMemoryEnrichmentProvider implements BookEnrichmentProvider {
  /** Keyed by `<olWorkKey>:<locale>`. */
  readonly works = new Map<string, WorkEnrichment>();

  addWork(olWorkKey: string, locale: Locale, work: Partial<WorkEnrichment>): this {
    this.works.set(`${olWorkKey}:${locale}`, {
      year: null,
      genres: [],
      summary: null,
      ...work,
    });
    return this;
  }

  findWork(olWorkKey: string, locale: Locale): Promise<WorkEnrichment | null> {
    return Promise.resolve(this.works.get(`${olWorkKey}:${locale}`) ?? null);
  }
}
