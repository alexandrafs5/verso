import { Module } from '@nestjs/common';
import { RateLimitModule } from '../../common/rate-limit/rate-limit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { FollowListener } from './follow.listener.js';
import { FollowRequestsController } from './follow-requests.controller.js';
import { FollowController } from './follow.controller.js';
import { FollowRepository } from './follow.repository.js';
import { FollowService } from './follow.service.js';
import { ProfilesController } from './profiles.controller.js';
import { ProfilesRepository } from './profiles.repository.js';
import { ProfilesService } from './profiles.service.js';
import { UserSearchController } from './user-search.controller.js';
import { SocialModule } from './social.module.js';

/** The profile and follow routes, apart from the policies that other modules import. */
@Module({
  imports: [AuthModule, RateLimitModule, SocialModule],
  controllers: [
    ProfilesController,
    FollowController,
    FollowRequestsController,
    UserSearchController,
  ],
  providers: [ProfilesService, ProfilesRepository, FollowService, FollowRepository, FollowListener],
})
export class ProfilesModule {}
