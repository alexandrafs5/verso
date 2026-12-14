import { Module } from '@nestjs/common';
import { loadJobsEnv } from '../../infra/jobs/jobs-env.js';
import { ImportsModule } from '../imports/imports.module.js';
import { ImportsTickTask } from '../imports/imports.tick-task.js';
import { MaintenanceModule } from '../maintenance/maintenance.module.js';
import { MaintenanceTickTask } from '../maintenance/maintenance.tick-task.js';
import { CRON_SECRET, CronSecretGuard } from './cron-secret.guard.js';
import { CronController } from './cron.controller.js';
import { CronService } from './cron.service.js';
import { TICK_TASKS, type TickTask } from './tick-task.js';

@Module({
  imports: [MaintenanceModule, ImportsModule],
  controllers: [CronController],
  providers: [
    CronService,
    CronSecretGuard,
    { provide: CRON_SECRET, useFactory: () => loadJobsEnv().cronSecret },
    // Register each task provider here. P6 adds reminders.daily.
    {
      provide: TICK_TASKS,
      useFactory: (maintenance: MaintenanceTickTask, imports: ImportsTickTask): TickTask[] => [
        maintenance,
        imports,
      ],
      inject: [MaintenanceTickTask, ImportsTickTask],
    },
  ],
})
export class CronModule {}
