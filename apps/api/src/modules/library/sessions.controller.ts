import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  type LogSessionBody,
  logSessionBodySchema,
  sessionIdSchema,
  type SessionList,
  type SessionListQuery,
  sessionListQuerySchema,
  type SessionWrite,
  type UpdateSessionBody,
  updateSessionBodySchema,
  userBookIdSchema,
} from '@verso/shared';
import { UserThrottlerGuard } from '../../common/rate-limit/user-throttler.guard.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentUser, SessionGuard, type AuthUser } from '../auth/index.js';
import { LibrarySessionsService } from './library-sessions.service.js';

/** HTTP and validation only. Writes count against the `writes` rate limit bucket (SPEC 26). */
@Controller('v1')
@UseGuards(SessionGuard, UserThrottlerGuard)
export class SessionsController {
  constructor(@Inject(LibrarySessionsService) private readonly sessions: LibrarySessionsService) {}

  /** Reads have no rate limit bucket. */
  @Get('library/:id/sessions')
  list(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(userBookIdSchema)) id: string,
    @Query(new ZodValidationPipe(sessionListQuerySchema)) query: SessionListQuery,
  ): Promise<SessionList> {
    return this.sessions.list(user, id, query);
  }

  @Post('library/:id/sessions')
  log(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(userBookIdSchema)) id: string,
    @Body(new ZodValidationPipe(logSessionBodySchema)) body: LogSessionBody,
  ): Promise<SessionWrite> {
    return this.sessions.log(user, id, body);
  }

  @Patch('sessions/:id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(sessionIdSchema)) id: string,
    @Body(new ZodValidationPipe(updateSessionBodySchema)) body: UpdateSessionBody,
  ): Promise<SessionWrite> {
    return this.sessions.update(user, id, body);
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(sessionIdSchema)) id: string,
  ): Promise<void> {
    return this.sessions.remove(user, id);
  }
}
