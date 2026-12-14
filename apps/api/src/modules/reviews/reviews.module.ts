import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { SocialModule } from '../social/social.module.js';
import { ReviewsController } from './reviews.controller.js';
import { ReviewsRepository } from './reviews.repository.js';
import { ReviewsService } from './reviews.service.js';

// The library module owns the write routes, the ownership check and the row lock (SPEC 34).
// This module owns the public list of a work page (SPEC 45).
@Module({
  imports: [AuthModule, CatalogModule, SocialModule],
  controllers: [ReviewsController],
  providers: [ReviewsService, ReviewsRepository],
  exports: [ReviewsService],
})
export class ReviewsModule {}
