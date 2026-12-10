import { Module } from '@nestjs/common';
import { RateLimitModule } from '../../common/rate-limit/rate-limit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { UsersModule } from '../users/users.module.js';
import { StatsCache } from './stats-cache.js';
import { StatsListener } from './stats.listener.js';
import { StatsController } from './stats.controller.js';
import { StatsRepository } from './stats.repository.js';
import { StatsService } from './stats.service.js';

@Module({
  imports: [AuthModule, RateLimitModule, UsersModule],
  controllers: [StatsController],
  providers: [StatsService, StatsRepository, StatsCache, StatsListener],
})
export class StatsModule {}
