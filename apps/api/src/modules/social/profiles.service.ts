import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  BOOK_STATUSES,
  ErrorCode,
  type LibraryCounts,
  type ProfileBook,
  type ProfileHeader,
  type ProfileHighlightsResponse,
  type ProfileLibraryQuery,
  type ProfileLibraryResponse,
  type ProfileListQuery,
  type ProfileRelationship,
  type ProfileReviewsResponse,
} from '@verso/shared';
import { ApiException } from '../../common/api-exception.js';
import { localToday } from '../reading/domain/local-date.js';
import { ProfileAccessPolicy, type ViewerId } from './domain/profile-access-policy.js';
import { VisibilityResolver } from './domain/visibility-resolver.js';
import {
  decodeProfileCursor,
  encodeProfileCursor,
  type ProfilePosition,
} from './domain/profile-cursor.js';
import { type ProfileBookRow, ProfilesRepository } from './profiles.repository.js';

const toBook = (row: ProfileBookRow): ProfileBook => ({
  workRef: row.work.id,
  title: row.work.title,
  authors: row.work.authors.map(({ author }) => author.name),
  coverUrl: row.edition.coverUrl,
});

function positionOf(cursor: string | undefined): ProfilePosition | null {
  if (cursor === undefined) return null;
  const position = decodeProfileCursor(cursor);
  if (!position) throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.INVALID_CURSOR);
  return position;
}

/** `rows` holds one more than the page when another page follows. */
function paged<Row>(rows: Row[], limit: number, position: (row: Row) => ProfilePosition) {
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    page,
    nextCursor: rows.length > limit && last ? encodeProfileCursor(position(last)) : null,
  };
}

/** Another reader's profile (SPEC 41). Every read goes through `ProfileAccessPolicy`. */
@Injectable()
export class ProfilesService {
  constructor(
    @Inject(ProfilesRepository) private readonly repo: ProfilesRepository,
    @Inject(ProfileAccessPolicy) private readonly access: ProfileAccessPolicy,
    @Inject(VisibilityResolver) private readonly visibility: VisibilityResolver,
  ) {}

  async header(viewerId: ViewerId, username: string): Promise<ProfileHeader> {
    const { owner, relationship, canViewContent } = await this.resolve(viewerId, username);
    const [counts, booksReadThisYear, favorites] = await Promise.all([
      this.repo.followCounts(owner.id),
      this.repo.countFinished(owner.id, localToday(owner.timeZone).slice(0, 4)),
      canViewContent ? this.repo.findFavorites(owner.id) : Promise.resolve([]),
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
      favorites: favorites.map(toBook),
    };
  }

  async library(
    viewerId: ViewerId,
    username: string,
    { cursor, limit, status }: ProfileLibraryQuery,
  ): Promise<ProfileLibraryResponse> {
    const owner = await this.openProfile(viewerId, username);
    const after = positionOf(cursor);
    const [rows, byStatus] = await Promise.all([
      this.repo.findLibrary(owner.id, status, { after, limit: limit + 1 }),
      this.repo.countByStatus(owner.id),
    ]);
    const { page, nextCursor } = paged(rows, limit, (row) => ({ at: row.addedAt, id: row.id }));

    const counts: LibraryCounts = { ALL: 0, READING: 0, READ: 0, WANT_TO_READ: 0, ABANDONED: 0 };
    for (const value of BOOK_STATUSES) {
      counts[value] = byStatus.get(value) ?? 0;
      counts.ALL += counts[value];
    }
    return {
      items: page.map((row) => ({
        ...toBook(row),
        status: row.status,
        rating: row.rating,
        readCount: row.readings.length,
      })),
      nextCursor,
      counts,
    };
  }

  async reviews(
    viewerId: ViewerId,
    username: string,
    { cursor, limit }: ProfileListQuery,
  ): Promise<ProfileReviewsResponse> {
    const owner = await this.openProfile(viewerId, username);
    const after = positionOf(cursor);
    const rows = await this.repo.findReviews(owner.id, { after, limit: limit + 1 });
    const { page, nextCursor } = paged(rows, limit, (row) => ({ at: row.createdAt, id: row.id }));
    return {
      items: page.map((row) => ({
        id: row.id,
        book: toBook(row.userBook),
        rating: row.userBook.rating,
        body: row.body,
        // A public review always answers; if one did not, hide its text behind the warning.
        containsSpoilers: row.containsSpoilers ?? true,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
      nextCursor,
    };
  }

  async highlights(
    viewerId: ViewerId,
    username: string,
    { cursor, limit }: ProfileListQuery,
  ): Promise<ProfileHighlightsResponse> {
    const owner = await this.openProfile(viewerId, username);
    const userDefault = owner.defaultAnnotationVisibility;
    const after = positionOf(cursor);
    const rows = await this.repo.findHighlights(owner.id, userDefault, {
      after,
      limit: limit + 1,
    });
    const { page, nextCursor } = paged(rows, limit, (row) => ({ at: row.createdAt, id: row.id }));
    return {
      items: page.map((row) => ({
        id: row.id,
        book: toBook(row.userBook),
        page: row.page,
        percentBp: row.percentBp,
        // A highlight always has text (database CHECK).
        text: row.text ?? '',
        createdAt: row.createdAt.toISOString(),
        notes: row.notes
          .filter((note) => {
            const resolved = this.visibility.resolve({
              item: note.visibility,
              parentAnnotation: row.visibility,
              book: row.userBook.annotationVisibility,
              userDefault,
            });
            return resolved.visibility === 'PUBLIC';
          })
          .map((note) => ({
            id: note.id,
            body: note.body,
            createdAt: note.createdAt.toISOString(),
          })),
      })),
      nextCursor,
    };
  }

  /** The owner of a profile the viewer may read, for a tab. 403 for a closed one. */
  private async openProfile(viewerId: ViewerId, username: string) {
    const { owner, canViewContent } = await this.resolve(viewerId, username);
    if (!canViewContent) throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN);
    return owner;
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
