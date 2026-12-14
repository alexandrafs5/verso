import { randomUUID } from 'node:crypto';
import { Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { PgBoss } from 'pg-boss';
import type { JobName, JobQueue } from './job-queue.js';

const POLLING_INTERVAL_SECONDS = 10;
const RETRY_LIMIT = 3;

/**
 * pg-boss behind JobQueue. It connects with the direct database URL (never a pooled one) and owns
 * the `pgboss` schema. Queues are created on first use because pg-boss needs them to exist.
 */
export class PgBossJobQueue implements JobQueue, OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(PgBossJobQueue.name);
  private readonly boss: PgBoss;
  private started: Promise<void> | null = null;
  private readonly queues = new Map<JobName, Promise<void>>();

  constructor(connectionString: string) {
    this.boss = new PgBoss({ connectionString, schema: 'pgboss' });
    this.boss.on('error', (error: Error) => this.logger.error(`pg-boss error: ${error.message}`));
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.start();
  }

  async onApplicationShutdown(): Promise<void> {
    if (!this.started) return;
    await this.started.catch(() => undefined);
    await this.boss.stop({ graceful: true, timeout: 10_000 });
  }

  start(): Promise<void> {
    this.started ??= this.boss.start().then(() => undefined);
    return this.started;
  }

  async enqueue<T extends object>(
    name: JobName,
    data: T,
    opts?: { singletonKey?: string; startAfter?: Date; singletonSeconds?: number },
  ): Promise<void> {
    await this.ensureQueue(name);
    await this.boss.send(name, data, {
      // 'short' queues keep one created job per key; a unique key per keyless job never collides.
      singletonKey: opts?.singletonKey ?? randomUUID(),
      ...(opts?.startAfter ? { startAfter: opts.startAfter } : {}),
      // Throttle: at most one job per key in each slot of this length, whatever its state.
      ...(opts?.singletonSeconds ? { singletonSeconds: opts.singletonSeconds } : {}),
    });
  }

  work<T extends object>(name: JobName, handler: (data: T) => Promise<void>): void {
    void this.ensureQueue(name)
      .then(() =>
        this.boss.work<T>(
          name,
          { pollingIntervalSeconds: POLLING_INTERVAL_SECONDS },
          async (jobs) => {
            for (const job of jobs) await handler(job.data);
          },
        ),
      )
      .catch((error: unknown) => {
        this.logger.error(
          `Could not register worker "${name}": ${error instanceof Error ? error.message : String(error)}`,
        );
      });
  }

  /** Deletes a queue and its jobs. Test cleanup only. */
  async deleteQueue(name: JobName): Promise<void> {
    await this.start();
    await this.boss.deleteQueue(name);
    this.queues.delete(name);
  }

  /** Counts jobs not yet finished in a queue. Test helper. */
  async pendingCount(name: JobName): Promise<number> {
    await this.ensureQueue(name);
    return (await this.boss.findJobs(name)).length;
  }

  private ensureQueue(name: JobName): Promise<void> {
    let ready = this.queues.get(name);
    if (!ready) {
      ready = this.start()
        .then(() => this.boss.createQueue(name, { policy: 'short', retryLimit: RETRY_LIMIT }))
        .catch((error: unknown) => {
          this.queues.delete(name);
          throw error;
        });
      this.queues.set(name, ready);
    }
    return ready;
  }
}
