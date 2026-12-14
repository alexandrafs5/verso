import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PgBossJobQueue } from './pg-boss-job-queue.js';

const url = process.env['DIRECT_DATABASE_URL'] ?? process.env['DATABASE_URL'];
if (!url)
  throw new Error('DIRECT_DATABASE_URL is required: start Postgres with docker compose up -d');

async function waitFor<T>(read: () => T | undefined, timeoutMs = 20_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = read();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error('Timed out waiting for the job');
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

describe('PgBossJobQueue (real Postgres)', () => {
  const queue = new PgBossJobQueue(url);
  const name = `test-${randomUUID()}`;

  beforeAll(async () => {
    await queue.onApplicationBootstrap();
  });

  afterAll(async () => {
    await queue.deleteQueue(name);
    await queue.onApplicationShutdown();
  });

  it('creates the pgboss schema on boot', async () => {
    const pool = new pg.Pool({ connectionString: url });
    try {
      const { rows } = await pool.query(
        "select 1 from information_schema.schemata where schema_name = 'pgboss'",
      );
      expect(rows).toHaveLength(1);
    } finally {
      await pool.end();
    }
  });

  it('delivers an enqueued job to the registered worker', async () => {
    const received: object[] = [];
    queue.work<{ n: number }>(name, async (data) => {
      received.push(data);
    });
    await queue.enqueue(name, { n: 1 });
    expect(await waitFor(() => received[0])).toEqual({ n: 1 });
  });

  it('creates one job for two enqueues with the same singletonKey while the first is pending', async () => {
    const single = `${name}-single`;
    await queue.enqueue(
      single,
      { n: 1 },
      { singletonKey: 'u1', startAfter: new Date(Date.now() + 3_600_000) },
    );
    await queue.enqueue(
      single,
      { n: 2 },
      { singletonKey: 'u1', startAfter: new Date(Date.now() + 3_600_000) },
    );
    const jobs = await queue.pendingCount(single);
    expect(jobs).toBe(1);
    await queue.deleteQueue(single);
  });

  it('throttles a keyed job to one per slot even after the first one completed', async () => {
    const throttled = `${name}-throttled`;
    const runs: object[] = [];
    queue.work(throttled, async (data) => {
      runs.push(data);
    });
    const opts = { singletonKey: 'daily', singletonSeconds: 86_400 };
    await queue.enqueue(throttled, { n: 1 }, opts);
    expect(await waitFor(() => runs[0])).toEqual({ n: 1 });
    await queue.enqueue(throttled, { n: 2 }, opts);
    await new Promise((resolve) => setTimeout(resolve, 12_000));
    expect(runs).toHaveLength(1);
    await queue.deleteQueue(throttled);
  }, 40_000);

  it('keeps every job that has no singletonKey', async () => {
    const keyless = `${name}-keyless`;
    const later = new Date(Date.now() + 3_600_000);
    await queue.enqueue(keyless, { n: 1 }, { startAfter: later });
    await queue.enqueue(keyless, { n: 2 }, { startAfter: later });
    expect(await queue.pendingCount(keyless)).toBe(2);
    await queue.deleteQueue(keyless);
  });
});
