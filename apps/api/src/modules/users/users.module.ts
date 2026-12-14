import { Module } from '@nestjs/common';
import { RateLimitModule } from '../../common/rate-limit/rate-limit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { AccountDeletionService } from './account-deletion.service.js';
import { UsersController } from './users.controller.js';
import { UsersRepository } from './users.repository.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [AuthModule, CatalogModule, RateLimitModule],
  controllers: [UsersController],
  providers: [UsersService, UsersRepository, AccountDeletionService],
  exports: [UsersService],
})
export class UsersModule {}
