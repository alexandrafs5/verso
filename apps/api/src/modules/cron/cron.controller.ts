import { Controller, HttpCode, Inject, Post, UseGuards } from '@nestjs/common';
import { CronSecretGuard } from './cron-secret.guard.js';
import { CronService, type TickResult } from './cron.service.js';

/** Called hourly by the cron-tick GitHub workflow. Lives outside the /api prefix (see setupApp). */
@Controller('internal/cron')
@UseGuards(CronSecretGuard)
export class CronController {
  constructor(@Inject(CronService) private readonly cron: CronService) {}

  @Post('tick')
  @HttpCode(200)
  tick(): Promise<TickResult> {
    return this.cron.runTick();
  }
}
