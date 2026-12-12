import { Module } from '@nestjs/common';
import { MaintenanceModule } from '../maintenance/maintenance.module.js';
import { MaintenanceTickTask } from '../maintenance/maintenance.tick-task.js';
import { loadJobsEnv } from '../../infra/jobs/jobs-env.js';
import { CRON_SECRET, CronSecretGuard } from './cron-secret.guard.js';
import { CronController } from './cron.controller.js';
import { CronService } from './cron.service.js';
import { TICK_TASKS, type TickTask } from './tick-task.js';

@Module({
  imports: [MaintenanceModule],
  controllers: [CronController],
  providers: [
    CronService,
    CronSecretGuard,
    { provide: CRON_SECRET, useFactory: () => loadJobsEnv().cronSecret },
    // Register each task provider here. P6 adds reminders.daily.
    {
      provide: TICK_TASKS,
      useFactory: (maintenance: MaintenanceTickTask): TickTask[] => [maintenance],
      inject: [MaintenanceTickTask],
    },
  ],
})
export class CronModule {}
