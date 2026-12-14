import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { JOB_QUEUE, type JobQueue } from '../../infra/jobs/job-queue.js';
import { IMPORT_GOODREADS_JOB, ImportRunner } from './import-runner.js';

export type ImportGoodreadsJobData = { importJobId: string };

/** Registers the worker of the Goodreads import job. */
@Injectable()
export class ImportGoodreadsJob implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(ImportRunner) private readonly runner: ImportRunner,
  ) {}

  onApplicationBootstrap(): void {
    this.queue.work<ImportGoodreadsJobData>(IMPORT_GOODREADS_JOB, ({ importJobId }) =>
      this.runner.run(importJobId),
    );
  }
}
