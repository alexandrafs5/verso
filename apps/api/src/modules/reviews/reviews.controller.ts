import { Controller, Get, Inject, Param, Query, UseGuards } from '@nestjs/common';
import {
  type WorkReviewsQuery,
  workReviewsQuerySchema,
  type WorkReviewsResponse,
} from '@verso/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentUser, SessionGuard, type AuthUser } from '../auth/index.js';
import { ReviewsService } from './reviews.service.js';

/** HTTP and validation only (SPEC 45). Needs a session. */
@Controller('v1/works/:ref/reviews')
@UseGuards(SessionGuard)
export class ReviewsController {
  constructor(@Inject(ReviewsService) private readonly reviews: ReviewsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Param('ref') ref: string,
    @Query(new ZodValidationPipe(workReviewsQuerySchema)) query: WorkReviewsQuery,
  ): Promise<WorkReviewsResponse> {
    return this.reviews.listForWork(user.id, ref, query);
  }
}
