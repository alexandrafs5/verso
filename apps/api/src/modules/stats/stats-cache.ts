import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ZodType } from 'zod';
import {
  EXTERNAL_CACHE_STORE,
  type ExternalCacheStore,
} from '../../infra/catalog/external-cache.js';

const TTL_SECONDS = 600;

const prefixOf = (userId: string) => `stats:${userId}:`;

/**
 * The stats of a user, kept for 10 minutes in `ExternalCache` (SPEC 36). It fails open: a cache
 * error is logged and the stats are computed.
 */
@Injectable()
export class StatsCache {
  private readonly logger = new Logger(StatsCache.name);

  constructor(@Inject(EXTERNAL_CACHE_STORE) private readonly store: ExternalCacheStore) {}

  /** The cached value under the user's `key`, else `compute()`, stored for the next call. */
  async remember<T>(
    userId: string,
    key: string,
    schema: ZodType<T>,
    compute: () => Promise<T>,
  ): Promise<T> {
    const fullKey = prefixOf(userId) + key;
    const cached = schema.safeParse(await this.safely(() => this.store.get(fullKey)));
    if (cached.success) return cached.data;
    const value = await compute();
    await this.safely(() => this.store.set(fullKey, value, TTL_SECONDS));
    return value;
  }

  /** Forgets every cached stat of the user. */
  async forget(userId: string): Promise<void> {
    await this.safely(() => this.store.deleteByPrefix(prefixOf(userId)));
  }

  private async safely<T>(operation: () => Promise<T>): Promise<T | null> {
    try {
      return await operation();
    } catch (error) {
      this.logger.warn(error instanceof Error ? error.message : 'Stats cache failed');
      return null;
    }
  }
}
