import { Controller, Get, Inject, Param, UseGuards } from '@nestjs/common';
import { goalYearParamSchema, type GoalStatus } from '@verso/shared';
import { UserThrottlerGuard } from '../../common/rate-limit/user-throttler.guard.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentUser, SessionGuard, type AuthUser } from '../auth/index.js';
import { GoalsService } from './goals.service.js';

/** HTTP only. `PUT` of the same path lives in the users module (SPEC 11). */
@Controller('v1/me/goals')
@UseGuards(SessionGuard, UserThrottlerGuard)
export class GoalsController {
  constructor(@Inject(GoalsService) private readonly goals: GoalsService) {}

  @Get(':year')
  get(
    @CurrentUser() user: AuthUser,
    @Param('year', new ZodValidationPipe(goalYearParamSchema)) year: number,
  ): Promise<GoalStatus> {
    return this.goals.get(user, year);
  }
}
