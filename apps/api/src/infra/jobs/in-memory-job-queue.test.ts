import { describe, expect, it, vi } from 'vitest';
import { InMemoryJobQueue } from './in-memory-job-queue.js';
import { createJobQueue } from './jobs.module.js';

describe('InMemoryJobQueue', () => {
  it('records enqueued jobs', async () => {
    const queue = new InMemoryJobQueue();
    await queue.enqueue('demo', { a: 1 });
    expect(queue.pending).toEqual([
      { name: 'demo', data: { a: 1 }, singletonKey: undefined, startAfter: undefined },
    ]);
  });

  it('drops a second job with the same singletonKey while the first is pending', async () => {
    const queue = new InMemoryJobQueue();
    await queue.enqueue('demo', { n: 1 }, { singletonKey: 'u1' });
    await queue.enqueue('demo', { n: 2 }, { singletonKey: 'u1' });
    await queue.enqueue('demo', { n: 3 }, { singletonKey: 'u2' });
    expect(queue.pending.map((job) => job.data)).toEqual([{ n: 1 }, { n: 3 }]);
  });

  it('runs pending jobs through the worker and clears them', async () => {
    const queue = new InMemoryJobQueue();
    const handler = vi.fn(async () => {});
    queue.work('demo', handler);
    await queue.enqueue('demo', { n: 1 });
    await queue.enqueue('other', { n: 2 });
    expect(await queue.runPending('demo')).toBe(1);
    expect(handler).toHaveBeenCalledWith({ n: 1 });
    expect(queue.pending.map((job) => job.name)).toEqual(['other']);
  });

  it('accepts the same singletonKey again once the first job ran', async () => {
    const queue = new InMemoryJobQueue();
    queue.work('demo', async () => {});
    await queue.enqueue('demo', {}, { singletonKey: 'u1' });
    await queue.runPending('demo');
    await queue.enqueue('demo', {}, { singletonKey: 'u1' });
    expect(queue.pending).toHaveLength(1);
  });

  it('drops a throttled job with the same key even after the first one ran', async () => {
    const queue = new InMemoryJobQueue();
    queue.work('demo', async () => {});
    const opts = { singletonKey: 'daily', singletonSeconds: 86_400 };
    await queue.enqueue('demo', {}, opts);
    await queue.runPending('demo');
    await queue.enqueue('demo', {}, opts);
    expect(queue.pending).toHaveLength(0);
  });

  it('throttles per name and key', async () => {
    const queue = new InMemoryJobQueue();
    await queue.enqueue('demo', {}, { singletonKey: 'a', singletonSeconds: 60 });
    await queue.enqueue('demo', {}, { singletonKey: 'b', singletonSeconds: 60 });
    await queue.enqueue('other', {}, { singletonKey: 'a', singletonSeconds: 60 });
    expect(queue.pending).toHaveLength(3);
  });

  it('throws when a name has no worker', async () => {
    await expect(new InMemoryJobQueue().runPending('demo')).rejects.toThrow(/No worker/);
  });
});

describe('createJobQueue', () => {
  it('returns the in-memory fake, with no database, when JOBS_ENABLED is false', () => {
    expect(createJobQueue({ JOBS_ENABLED: 'false' })).toBeInstanceOf(InMemoryJobQueue);
  });
});
