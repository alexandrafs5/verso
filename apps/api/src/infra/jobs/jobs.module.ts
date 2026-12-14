import { Global, Module } from '@nestjs/common';
import { InMemoryJobQueue } from './in-memory-job-queue.js';
import { JOB_QUEUE, type JobQueue } from './job-queue.js';
import { loadJobsEnv } from './jobs-env.js';
import { PgBossJobQueue } from './pg-boss-job-queue.js';

export function createJobQueue(source: NodeJS.ProcessEnv = process.env): JobQueue {
  const env = loadJobsEnv(source);
  if (!env.jobsEnabled) return new InMemoryJobQueue();
  return new PgBossJobQueue(env.directDatabaseUrl as string);
}

@Global()
@Module({
  providers: [{ provide: JOB_QUEUE, useFactory: () => createJobQueue() }],
  exports: [JOB_QUEUE],
})
export class JobsModule {}
