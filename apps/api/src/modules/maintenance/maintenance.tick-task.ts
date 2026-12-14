import { Inject, Injectable } from '@nestjs/common';
import { JOB_QUEUE, type JobQueue } from '../../infra/jobs/job-queue.js';
import type { TickTask } from '../cron/tick-task.js';
import { MAINTENANCE_CLEANUP_JOB } from './maintenance.service.js';

const ONE_DAY_SECONDS = 24 * 60 * 60;

/**
 * Runs on every hourly tick. The queue throttles the job to one per 24 h slot, whatever the state of
 * the first, so a finished job is not enqueued again on the next tick (SPEC 49).
 */
@Injectable()
export class MaintenanceTickTask implements TickTask {
  readonly name = MAINTENANCE_CLEANUP_JOB;

  constructor(@Inject(JOB_QUEUE) private readonly queue: JobQueue) {}

  async run(): Promise<void> {
    await this.queue.enqueue(
      MAINTENANCE_CLEANUP_JOB,
      {},
      { singletonKey: MAINTENANCE_CLEANUP_JOB, singletonSeconds: ONE_DAY_SECONDS },
    );
  }
}
