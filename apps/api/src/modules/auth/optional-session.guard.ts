import { type ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { SessionGuard } from './session.guard.js';

/**
 * For reads open to visitors (SPEC 41): sets `req.user` when there is a valid session and lets the
 * request through when there is none.
 */
@Injectable()
export class OptionalSessionGuard extends SessionGuard {
  override async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      return await super.canActivate(context);
    } catch (error) {
      if (error instanceof UnauthorizedException) return true;
      throw error;
    }
  }
}
