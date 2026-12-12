import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  type FollowRequestsResponse,
  followerIdParamSchema,
  followRequestIdParamSchema,
} from '@verso/shared';
import { UserThrottlerGuard } from '../../common/rate-limit/user-throttler.guard.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentUser, SessionGuard, type AuthUser } from '../auth/index.js';
import { FollowService } from './follow.service.js';

/** HTTP and validation only. The owner answers requests and removes followers (SPEC 43). */
@Controller('v1/me')
@UseGuards(SessionGuard, UserThrottlerGuard)
export class FollowRequestsController {
  constructor(@Inject(FollowService) private readonly follows: FollowService) {}

  @Get('follow-requests')
  requests(@CurrentUser() user: AuthUser): Promise<FollowRequestsResponse> {
    return this.follows.requests(user);
  }

  @Post('follow-requests/:id/accept')
  @HttpCode(HttpStatus.NO_CONTENT)
  accept(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(followRequestIdParamSchema)) id: string,
  ): Promise<void> {
    return this.follows.accept(user, id);
  }

  @Post('follow-requests/:id/decline')
  @HttpCode(HttpStatus.NO_CONTENT)
  decline(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodValidationPipe(followRequestIdParamSchema)) id: string,
  ): Promise<void> {
    return this.follows.decline(user, id);
  }

  @Delete('followers/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeFollower(
    @CurrentUser() user: AuthUser,
    @Param('userId', new ZodValidationPipe(followerIdParamSchema)) userId: string,
  ): Promise<void> {
    return this.follows.removeFollower(user, userId);
  }
}
