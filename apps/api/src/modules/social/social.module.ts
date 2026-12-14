import { Module } from '@nestjs/common';
import { FollowPolicy } from './domain/follow-policy.js';
import { ProfileAccessPolicy } from './domain/profile-access-policy.js';
import { VisibilityResolver } from './domain/visibility-resolver.js';

@Module({
  providers: [VisibilityResolver, ProfileAccessPolicy, FollowPolicy],
  exports: [VisibilityResolver, ProfileAccessPolicy, FollowPolicy],
})
export class SocialModule {}
