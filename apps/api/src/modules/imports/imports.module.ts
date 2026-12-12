import { Module } from '@nestjs/common';
import { RateLimitModule } from '../../common/rate-limit/rate-limit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CsvUploadInterceptor } from './csv-upload.interceptor.js';
import { ImportsController } from './imports.controller.js';
import { ImportsRepository } from './imports.repository.js';
import { ImportsService } from './imports.service.js';

@Module({
  imports: [AuthModule, RateLimitModule],
  controllers: [ImportsController],
  providers: [ImportsService, ImportsRepository, CsvUploadInterceptor],
})
export class ImportsModule {}
