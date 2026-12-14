import { Controller, Get, Inject, Query, Res, UseGuards } from '@nestjs/common';
import { type ExportQuery, exportQuerySchema } from '@verso/shared';
import type { Response } from 'express';
import { RateLimit, RateLimitBucket } from '../../common/rate-limit/rate-limit.js';
import { UserThrottlerGuard } from '../../common/rate-limit/user-throttler.guard.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentUser, SessionGuard, type AuthUser } from '../auth/index.js';
import { ExportsService } from './exports.service.js';

/** HTTP only. One request reads the whole library, so it has its own bucket (SPEC 57). */
@Controller('v1/me/export')
@UseGuards(SessionGuard, UserThrottlerGuard)
export class ExportsController {
  constructor(@Inject(ExportsService) private readonly exports: ExportsService) {}

  @Get()
  @RateLimit(RateLimitBucket.EXPORT)
  async download(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(exportQuerySchema)) query: ExportQuery,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const file = await this.exports.file(user, query.format);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    return file.body;
  }
}
