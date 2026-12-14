import { Module } from '@nestjs/common';
import { ImportsModule } from '../imports/imports.module.js';
import { NotificationsModule } from '../notifications/index.js';
import { MaintenanceCleanupJob } from './maintenance-cleanup.job.js';
import { MaintenanceService } from './maintenance.service.js';
import { MaintenanceTickTask } from './maintenance.tick-task.js';

@Module({
  imports: [ImportsModule, NotificationsModule],
  providers: [MaintenanceService, MaintenanceCleanupJob, MaintenanceTickTask],
  exports: [MaintenanceTickTask],
})
export class MaintenanceModule {}
