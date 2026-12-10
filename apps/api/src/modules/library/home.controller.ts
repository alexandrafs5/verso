import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import type { HomeResponse } from '@verso/shared';
import { UserThrottlerGuard } from '../../common/rate-limit/user-throttler.guard.js';
import { CurrentUser, SessionGuard, type AuthUser } from '../auth/index.js';
import { HomeService } from './home.service.js';

/** HTTP only. A read: no rate limit bucket (SPEC 29). */
@Controller('v1/home')
@UseGuards(SessionGuard, UserThrottlerGuard)
export class HomeController {
  constructor(@Inject(HomeService) private readonly home: HomeService) {}

  @Get()
  get(@CurrentUser() user: AuthUser): Promise<HomeResponse> {
    return this.home.get(user);
  }
}
