import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  type PutReviewBody,
  putReviewBodySchema,
  type ReviewResponse,
  userBookIdSchema,
} from '@verso/shared';
import { UserThrottlerGuard } from '../../common/rate-limit/user-throttler.guard.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentUser, SessionGuard, type AuthUser } from '../auth/index.js';
import { LibraryReviewsService } from './library-reviews.service.js';

/** HTTP and validation only. Writes count against the `writes` rate limit bucket (SPEC 34). */
@Controller('v1/library/:id/review')
@UseGuards(SessionGuard, UserThrottlerGuard)
export class ReviewsController {
  constructor(@Inject(LibraryReviewsService) private readonly reviews: LibraryReviewsService) {}

  /** Reads have no rate limit bucket. */
  @Get()
  find(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(userBookIdSchema)) id: string,
  ): Promise<ReviewResponse> {
    return this.reviews.find(user, id);
  }

  @Put()
  put(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(userBookIdSchema)) id: string,
    @Body(new ZodValidationPipe(putReviewBodySchema)) body: PutReviewBody,
  ): Promise<ReviewResponse> {
    return this.reviews.put(user, id, body);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(userBookIdSchema)) id: string,
  ): Promise<void> {
    return this.reviews.remove(user, id);
  }
}
