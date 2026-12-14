import { createHash, timingSafeEqual } from 'node:crypto';
import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { ErrorCode } from '@verso/shared';
import type { Request } from 'express';
import { ApiException } from '../../common/api-exception.js';

/** The configured tick secret, or undefined when none is set (every tick is then rejected). */
export const CRON_SECRET = Symbol('CRON_SECRET');

const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

/** Shared-secret check for /internal/cron/*. Constant-time; an unset secret never lets anyone in. */
@Injectable()
export class CronSecretGuard implements CanActivate {
  constructor(@Inject(CRON_SECRET) private readonly secret: string | undefined) {}

  canActivate(context: ExecutionContext): boolean {
    const header = context.switchToHttp().getRequest<Request>().headers['x-cron-secret'];
    const provided = typeof header === 'string' ? header : undefined;
    // Hash both sides so lengths match and the comparison time does not depend on the secret.
    const matches =
      this.secret !== undefined &&
      provided !== undefined &&
      timingSafeEqual(digest(provided), digest(this.secret));
    if (!matches) throw new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED);
    return true;
  }
}
