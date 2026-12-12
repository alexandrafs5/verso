import { Inject, Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  FOLLOW_ACCEPTED,
  FOLLOW_CREATED,
  FOLLOW_REQUEST_CANCELLED,
  FOLLOW_REQUEST_DECLINED,
  FOLLOW_REQUESTED,
  type FollowAccepted,
  type FollowCreated,
  type FollowRequestCancelled,
  type FollowRequestDeclined,
  type FollowRequested,
} from '../../common/events/follow-events.js';
import { IMPORT_FINISHED, type ImportFinished } from '../../common/events/import-events.js';
import {
  MANUAL_BOOK_APPROVED,
  type ManualBookApproved,
} from '../../common/events/manual-book-events.js';
import {
  followAcceptedDraft,
  followRequestDraft,
  importFinishedDraft,
  manualBookApprovedDraft,
  newFollowerDraft,
} from './domain/notification-drafts.js';
import { NotificationsService } from './notifications.service.js';

/** Turns social events into notifications, so `social` never calls `notifications` (SPEC 48). */
@Injectable()
export class NotificationsListener {
  constructor(@Inject(NotificationsService) private readonly notifications: NotificationsService) {}

  @OnEvent(FOLLOW_REQUESTED)
  onFollowRequested(event: FollowRequested): Promise<void> {
    return this.notifications.notify(followRequestDraft(event));
  }

  @OnEvent(FOLLOW_CREATED)
  onFollowCreated(event: FollowCreated): Promise<void> {
    return this.notifications.notify(newFollowerDraft(event));
  }

  @OnEvent(FOLLOW_ACCEPTED)
  async onFollowAccepted(event: FollowAccepted): Promise<void> {
    await this.notifications.clearFollowRequest(event.followingId, event.followerId);
    await this.notifications.notify(followAcceptedDraft(event));
  }

  @OnEvent(FOLLOW_REQUEST_DECLINED)
  onFollowRequestDeclined(event: FollowRequestDeclined): Promise<void> {
    return this.notifications.clearFollowRequest(event.targetId, event.requesterId);
  }

  @OnEvent(FOLLOW_REQUEST_CANCELLED)
  onFollowRequestCancelled(event: FollowRequestCancelled): Promise<void> {
    return this.notifications.clearFollowRequest(event.targetId, event.requesterId);
  }

  @OnEvent(MANUAL_BOOK_APPROVED)
  onManualBookApproved(event: ManualBookApproved): Promise<void> {
    return this.notifications.notify(manualBookApprovedDraft(event));
  }

  @OnEvent(IMPORT_FINISHED)
  onImportFinished(event: ImportFinished): Promise<void> {
    return this.notifications.notify(importFinishedDraft(event));
  }
}
