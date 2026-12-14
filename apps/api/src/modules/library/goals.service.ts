import { Inject, Injectable } from '@nestjs/common';
import type { GoalStatus } from '@verso/shared';
import type { AuthUser } from '../auth/index.js';
import { ReadingService } from '../reading/reading.service.js';
import { UsersService } from '../users/users.service.js';

/** The yearly goal of the session user with the books finished that year (SPEC 30). */
@Injectable()
export class GoalsService {
  constructor(
    @Inject(ReadingService) private readonly readings: ReadingService,
    @Inject(UsersService) private readonly users: UsersService,
  ) {}

  async get(user: AuthUser, year: number): Promise<GoalStatus> {
    this.users.assertGoalYear(year, user.timeZone);
    const [targetBooks, finished] = await Promise.all([
      this.users.goalTarget(user.id, year),
      this.readings.finishedBetween(user.id, `${year}-01-01`, `${year}-12-31`),
    ]);
    return { year, targetBooks, finished };
  }
}
