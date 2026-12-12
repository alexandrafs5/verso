import { Module } from '@nestjs/common';
import { RateLimitModule } from '../../common/rate-limit/rate-limit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AdminManualBooksController } from './admin-manual-books.controller.js';
import { AdminManualBooksRepository } from './admin-manual-books.repository.js';
import { AdminManualBooksService } from './admin-manual-books.service.js';

@Module({
  imports: [AuthModule, RateLimitModule],
  controllers: [AdminManualBooksController],
  providers: [AdminManualBooksService, AdminManualBooksRepository],
})
export class AdminModule {}
