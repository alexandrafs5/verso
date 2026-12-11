import { Controller, Get, Inject, Param, UseGuards } from '@nestjs/common';
import { type ProfileHeader, usernameParamSchema } from '@verso/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentUser, OptionalSessionGuard, type AuthUser } from '../auth/index.js';
import { ProfilesService } from './profiles.service.js';

/** HTTP and validation only. Open to visitors; the service decides what they may see. */
@Controller('v1/users/:username')
@UseGuards(OptionalSessionGuard)
export class ProfilesController {
  constructor(@Inject(ProfilesService) private readonly profiles: ProfilesService) {}

  @Get()
  header(
    @CurrentUser() user: AuthUser | undefined,
    @Param('username', new ZodValidationPipe(usernameParamSchema)) username: string,
  ): Promise<ProfileHeader> {
    return this.profiles.header(user?.id ?? null, username);
  }
}
