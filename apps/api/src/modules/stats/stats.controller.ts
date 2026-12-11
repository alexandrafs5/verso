import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import {
  type CalendarQuery,
  calendarQuerySchema,
  type CalendarResponse,
  type StatsBooksQuery,
  statsBooksQuerySchema,
  type StatsBooksResponse,
  type StatsQuery,
  statsQuerySchema,
  type StatsResponse,
} from '@verso/shared';
import { UserThrottlerGuard } from '../../common/rate-limit/user-throttler.guard.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentUser, SessionGuard, type AuthUser } from '../auth/index.js';
import { StatsService } from './stats.service.js';

/** HTTP only. Reads: no rate limit bucket (SPEC 36). */
@Controller('v1/me/stats')
@UseGuards(SessionGuard, UserThrottlerGuard)
export class StatsController {
  constructor(@Inject(StatsService) private readonly stats: StatsService) {}

  @Get()
  get(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(statsQuerySchema)) query: StatsQuery,
  ): Promise<StatsResponse> {
    return this.stats.get(user, query);
  }

  @Get('books')
  books(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(statsBooksQuerySchema)) query: StatsBooksQuery,
  ): Promise<StatsBooksResponse> {
    return this.stats.books(user, query);
  }

  @Get('calendar')
  calendar(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(calendarQuerySchema)) query: CalendarQuery,
  ): Promise<CalendarResponse> {
    return this.stats.calendar(user, query.year);
  }
}
