import { Module } from '@nestjs/common';
import { ReviewsRepository } from './reviews.repository.js';
import { ReviewsService } from './reviews.service.js';

// The library module owns the routes, the ownership check and the row lock (SPEC 34).
@Module({
  providers: [ReviewsService, ReviewsRepository],
  exports: [ReviewsService],
})
export class ReviewsModule {}
