import { Module } from '@nestjs/common';
import { loadJobsEnv } from '../../infra/jobs/jobs-env.js';
import { CRON_SECRET, CronSecretGuard } from './cron-secret.guard.js';
import { CronController } from './cron.controller.js';
import { CronService } from './cron.service.js';
import { TICK_TASKS, type TickTask } from './tick-task.js';

@Module({
  controllers: [CronController],
  providers: [
    CronService,
    CronSecretGuard,
    { provide: CRON_SECRET, useFactory: () => loadJobsEnv().cronSecret },
    // Empty today. M9.3 and P6 turn this into a factory that injects their tasks.
    { provide: TICK_TASKS, useValue: [] as TickTask[] },
  ],
})
export class CronModule {}
