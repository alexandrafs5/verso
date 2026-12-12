import { Module } from '@nestjs/common';
import { RateLimitModule } from '../../common/rate-limit/rate-limit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { LibraryModule } from '../library/library.module.js';
import { UsersModule } from '../users/users.module.js';
import { CsvUploadInterceptor } from './csv-upload.interceptor.js';
import { ImportGoodreadsJob } from './import-goodreads.job.js';
import { IMPORT_ROW_INTERVAL_MS, IMPORT_SLEEP, ImportRunner } from './import-runner.js';
import { loadImportRowIntervalMs } from './imports-env.js';
import { ImportResolver } from './import-resolver.js';
import { ImportsController } from './imports.controller.js';
import { ImportsRepository } from './imports.repository.js';
import { ImportsService } from './imports.service.js';
import { ImportsTickTask } from './imports.tick-task.js';

@Module({
  imports: [AuthModule, CatalogModule, RateLimitModule, LibraryModule, UsersModule],
  controllers: [ImportsController],
  providers: [
    ImportsService,
    ImportResolver,
    ImportsRepository,
    CsvUploadInterceptor,
    ImportRunner,
    ImportGoodreadsJob,
    ImportsTickTask,
    { provide: IMPORT_ROW_INTERVAL_MS, useFactory: () => loadImportRowIntervalMs() },
    {
      provide: IMPORT_SLEEP,
      useValue: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
    },
  ],
  exports: [ImportsService, ImportsTickTask],
})
export class ImportsModule {}
