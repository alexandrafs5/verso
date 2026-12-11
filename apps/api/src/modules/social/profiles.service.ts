import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ErrorCode, type ProfileHeader, type ProfileRelationship } from '@verso/shared';
import { ApiException } from '../../common/api-exception.js';
import { localToday } from '../reading/domain/local-date.js';
import { ProfileAccessPolicy, type ViewerId } from './domain/profile-access-policy.js';
import { ProfilesRepository } from './profiles.repository.js';

/** Another reader's profile (SPEC 41). Every read goes through `ProfileAccessPolicy`. */
@Injectable()
export class ProfilesService {
  constructor(
    @Inject(ProfilesRepository) private readonly repo: ProfilesRepository,
    @Inject(ProfileAccessPolicy) private readonly access: ProfileAccessPolicy,
  ) {}

  async header(viewerId: ViewerId, username: string): Promise<ProfileHeader> {
    const { owner, relationship, canViewContent } = await this.resolve(viewerId, username);
    const [counts, booksReadThisYear] = await Promise.all([
      this.repo.followCounts(owner.id),
      this.repo.countFinished(owner.id, localToday(owner.timeZone).slice(0, 4)),
    ]);
    return {
      username: owner.username ?? username,
      name: owner.name,
      image: owner.image,
      bio: canViewContent ? owner.bio : null,
      profileVisibility: owner.profileVisibility,
      followerCount: counts.followers,
      followingCount: counts.following,
      booksReadThisYear,
      relationship,
      canViewContent,
    };
  }

  /** The profile and what the viewer is to it. 404 for an unknown or unfinished account. */
  private async resolve(viewerId: ViewerId, username: string) {
    const owner = await this.repo.findOwner(username);
    if (!owner) throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
    const relationship = await this.relationship(viewerId, owner.id);
    const canViewContent = this.access.canViewProfileContent(
      viewerId,
      owner,
      relationship === 'FOLLOWING',
    );
    return { owner, relationship, canViewContent };
  }

  private async relationship(viewerId: ViewerId, ownerId: string): Promise<ProfileRelationship> {
    if (viewerId === null) return 'NONE';
    if (viewerId === ownerId) return 'SELF';
    if (await this.repo.isFollowing(viewerId, ownerId)) return 'FOLLOWING';
    return (await this.repo.hasPendingRequest(viewerId, ownerId)) ? 'REQUESTED' : 'NONE';
  }
}
