import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { JOB_QUEUE, type JobQueue } from '../../infra/jobs/job-queue.js';
import { MAINTENANCE_CLEANUP_JOB, MaintenanceService } from './maintenance.service.js';

/** Registers the worker for the daily cleanup job. */
@Injectable()
export class MaintenanceCleanupJob implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(MaintenanceService) private readonly maintenance: MaintenanceService,
  ) {}

  onApplicationBootstrap(): void {
    this.queue.work(MAINTENANCE_CLEANUP_JOB, () => this.maintenance.run(new Date()));
  }
}
