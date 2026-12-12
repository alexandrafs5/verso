import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import {
  type SearchUsersQuery,
  searchUsersQuerySchema,
  type UserSearchResponse,
} from '@verso/shared';
import { RateLimit, RateLimitBucket } from '../../common/rate-limit/rate-limit.js';
import { UserThrottlerGuard } from '../../common/rate-limit/user-throttler.guard.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentUser, SessionGuard, type AuthUser } from '../auth/index.js';
import { ProfilesService } from './profiles.service.js';

/** HTTP and validation only (SPEC 44). Needs a session; counts against the `search` bucket. */
@Controller('v1/search/users')
@UseGuards(SessionGuard, UserThrottlerGuard)
export class UserSearchController {
  constructor(@Inject(ProfilesService) private readonly profiles: ProfilesService) {}

  @Get()
  @RateLimit(RateLimitBucket.SEARCH)
  search(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(searchUsersQuerySchema)) query: SearchUsersQuery,
  ): Promise<UserSearchResponse> {
    return this.profiles.searchUsers(user.id, query);
  }
}
