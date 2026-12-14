import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { InMemoryExternalCache } from '../../infra/catalog/in-memory-external-cache.js';
import { StatsCache } from './stats-cache.js';

const schema = z.object({ n: z.number() });

describe('StatsCache', () => {
  it('computes once and keeps the value for 10 minutes, per user', async () => {
    const store = new InMemoryExternalCache();
    const cache = new StatsCache(store);
    const compute = vi.fn().mockResolvedValue({ n: 1 });

    await cache.remember('u1', 'all', schema, compute);
    expect(await cache.remember('u1', 'all', schema, compute)).toEqual({ n: 1 });
    expect(compute).toHaveBeenCalledTimes(1);
    expect(store.ttlSecondsLeft('stats:u1:all')).toBe(600);

    await cache.remember('u2', 'all', schema, compute);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('forgets only that user', async () => {
    const store = new InMemoryExternalCache();
    const cache = new StatsCache(store);
    await cache.remember('u1', 'all', schema, () => Promise.resolve({ n: 1 }));
    await cache.remember('u2', 'all', schema, () => Promise.resolve({ n: 2 }));

    await cache.forget('u1');

    expect(store.size).toBe(1);
  });

  it('computes again when the payload does not match the schema', async () => {
    const store = new InMemoryExternalCache();
    await store.set('stats:u1:all', { n: 'old shape' }, 600);

    const value = await new StatsCache(store).remember('u1', 'all', schema, () =>
      Promise.resolve({ n: 3 }),
    );

    expect(value).toEqual({ n: 3 });
  });

  it('answers when the store fails', async () => {
    const broken = new InMemoryExternalCache();
    broken.get = () => Promise.reject(new Error('down'));
    broken.set = () => Promise.reject(new Error('down'));
    broken.deleteByPrefix = () => Promise.reject(new Error('down'));
    const cache = new StatsCache(broken);

    await expect(
      cache.remember('u1', 'all', schema, () => Promise.resolve({ n: 4 })),
    ).resolves.toEqual({ n: 4 });
    await expect(cache.forget('u1')).resolves.toBeUndefined();
  });
});
