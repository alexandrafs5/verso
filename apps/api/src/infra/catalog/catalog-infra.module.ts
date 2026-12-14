import { Global, Module } from '@nestjs/common';
import {
  BOOK_ENRICHMENT_PROVIDER,
  type BookEnrichmentProvider,
} from '../enrichment/book-enrichment-provider.js';
import { WikimediaProvider } from '../enrichment/wikimedia.provider.js';
import { type CatalogEnv, loadCatalogEnv } from './catalog-env.js';
import { CATALOG_PROVIDER, type CatalogProvider } from './catalog-provider.js';
import { EXTERNAL_CACHE_STORE, type ExternalCacheStore } from './external-cache.js';
import { ExternalCacheRepository } from './external-cache.repository.js';
import { OpenLibraryProvider } from './open-library.provider.js';

export function createCatalogProvider(env: CatalogEnv, cache: ExternalCacheStore): CatalogProvider {
  return new OpenLibraryProvider({
    contact: env.OPEN_LIBRARY_CONTACT,
    cache,
    ...(env.OPEN_LIBRARY_BASE_URL ? { baseUrl: env.OPEN_LIBRARY_BASE_URL } : {}),
  });
}

export function createEnrichmentProvider(
  env: CatalogEnv,
  cache: ExternalCacheStore,
): BookEnrichmentProvider {
  return new WikimediaProvider({
    contact: env.OPEN_LIBRARY_CONTACT,
    cache,
    ...(env.WIKIMEDIA_BASE_URL ? { baseUrl: env.WIKIMEDIA_BASE_URL } : {}),
  });
}

/**
 * Exposes CATALOG_PROVIDER (Open Library), BOOK_ENRICHMENT_PROVIDER (Wikimedia) and
 * EXTERNAL_CACHE_STORE (Postgres).
 * Tests provide InMemoryCatalogProvider under the same CATALOG_PROVIDER token.
 */
@Global()
@Module({
  providers: [
    ExternalCacheRepository,
    { provide: EXTERNAL_CACHE_STORE, useExisting: ExternalCacheRepository },
    {
      provide: CATALOG_PROVIDER,
      useFactory: (cache: ExternalCacheStore) => createCatalogProvider(loadCatalogEnv(), cache),
      inject: [EXTERNAL_CACHE_STORE],
    },
    {
      provide: BOOK_ENRICHMENT_PROVIDER,
      useFactory: (cache: ExternalCacheStore) => createEnrichmentProvider(loadCatalogEnv(), cache),
      inject: [EXTERNAL_CACHE_STORE],
    },
  ],
  exports: [CATALOG_PROVIDER, BOOK_ENRICHMENT_PROVIDER, EXTERNAL_CACHE_STORE],
})
export class CatalogInfraModule {}
