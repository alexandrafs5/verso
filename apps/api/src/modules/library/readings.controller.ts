import { Body, Controller, Get, Inject, Param, Patch, UseGuards } from '@nestjs/common';
import {
  type Reading,
  readingIdSchema,
  type ReadingsResponse,
  type UpdateReadingBody,
  updateReadingBodySchema,
  userBookIdSchema,
} from '@verso/shared';
import { UserThrottlerGuard } from '../../common/rate-limit/user-throttler.guard.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentUser, SessionGuard, type AuthUser } from '../auth/index.js';
import { LibraryReadingsService } from './library-readings.service.js';

/** HTTP and validation only. Writes count against the `writes` rate limit bucket (SPEC 28). */
@Controller('v1')
@UseGuards(SessionGuard, UserThrottlerGuard)
export class ReadingsController {
  constructor(@Inject(LibraryReadingsService) private readonly readings: LibraryReadingsService) {}

  /** Reads have no rate limit bucket. */
  @Get('library/:id/readings')
  list(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(userBookIdSchema)) id: string,
  ): Promise<ReadingsResponse> {
    return this.readings.list(user, id);
  }

  @Patch('readings/:id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(readingIdSchema)) id: string,
    @Body(new ZodValidationPipe(updateReadingBodySchema)) body: UpdateReadingBody,
  ): Promise<Reading> {
    return this.readings.update(user, id, body);
  }
}
