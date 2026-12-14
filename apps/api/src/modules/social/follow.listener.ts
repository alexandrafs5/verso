import { Inject, Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  PROFILE_VISIBILITY_CHANGED,
  type ProfileVisibilityChanged,
} from '../../common/events/profile-visibility-changed.js';
import { FollowPolicy } from './domain/follow-policy.js';
import { FollowService } from './follow.service.js';

/** Reacts to other modules' events, so `users` never calls `social` (SPEC 43). */
@Injectable()
export class FollowListener {
  constructor(
    @Inject(FollowService) private readonly follows: FollowService,
    @Inject(FollowPolicy) private readonly policy: FollowPolicy,
  ) {}

  @OnEvent(PROFILE_VISIBILITY_CHANGED)
  async onProfileVisibilityChanged({ userId, from, to }: ProfileVisibilityChanged): Promise<void> {
    if (this.policy.acceptsPendingRequests(from, to)) await this.follows.acceptAllPending(userId);
  }
}
