import {
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { type FollowResponse, usernameParamSchema } from '@verso/shared';
import { UserThrottlerGuard } from '../../common/rate-limit/user-throttler.guard.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentUser, SessionGuard, type AuthUser } from '../auth/index.js';
import { FollowService } from './follow.service.js';

/** HTTP and validation only. Both writes count against the `writes` rate limit bucket. */
@Controller('v1/users/:username/follow')
@UseGuards(SessionGuard, UserThrottlerGuard)
export class FollowController {
  constructor(@Inject(FollowService) private readonly follows: FollowService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  follow(
    @CurrentUser() user: AuthUser,
    @Param('username', new ZodValidationPipe(usernameParamSchema)) username: string,
  ): Promise<FollowResponse> {
    return this.follows.follow(user, username);
  }

  @Delete()
  @HttpCode(HttpStatus.OK)
  unfollow(
    @CurrentUser() user: AuthUser,
    @Param('username', new ZodValidationPipe(usernameParamSchema)) username: string,
  ): Promise<FollowResponse> {
    return this.follows.unfollow(user, username);
  }
}
