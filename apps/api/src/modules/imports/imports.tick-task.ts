import { Inject, Injectable } from '@nestjs/common';
import { JOB_QUEUE, type JobQueue } from '../../infra/jobs/job-queue.js';
import type { TickTask } from '../cron/tick-task.js';
import { IMPORT_GOODREADS_JOB, STALE_AFTER_MS } from './import-runner.js';
import { ImportsRepository } from './imports.repository.js';

export const importJobKey = (importJobId: string): string => `import:${importJobId}`;

/**
 * Picks up imports nobody is running: `QUEUED` ones whose enqueue was lost and `RUNNING` ones whose
 * worker went to sleep with the API (SPEC 55).
 */
@Injectable()
export class ImportsTickTask implements TickTask {
  readonly name = IMPORT_GOODREADS_JOB;

  constructor(
    @Inject(ImportsRepository) private readonly repo: ImportsRepository,
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
  ) {}

  async run(now: Date): Promise<void> {
    const stale = await this.repo.findStale(new Date(now.getTime() - STALE_AFTER_MS));
    for (const importJobId of stale) {
      await this.queue.enqueue(
        IMPORT_GOODREADS_JOB,
        { importJobId },
        { singletonKey: importJobKey(importJobId) },
      );
    }
  }
}
