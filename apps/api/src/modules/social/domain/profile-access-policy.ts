import type { Visibility } from '@verso/shared';

export type ProfileOwner = { id: string; profileVisibility: Visibility };

/** `null` is an anonymous visitor. */
export type ViewerId = string | null;

/**
 * Who may read another user's content. Item visibility arrives already resolved: annotations and
 * notes go through `VisibilityResolver` first. Nobody, admins included, has extra access.
 */
export class ProfileAccessPolicy {
  canViewProfileContent(
    viewerId: ViewerId,
    owner: ProfileOwner,
    isApprovedFollower: boolean,
  ): boolean {
    if (viewerId === owner.id) return true;
    if (owner.profileVisibility === 'PUBLIC') return true;
    return viewerId !== null && isApprovedFollower;
  }

  canViewBook(
    viewerId: ViewerId,
    owner: ProfileOwner,
    isApprovedFollower: boolean,
    book: { hiddenFromProfile: boolean },
  ): boolean {
    if (viewerId === owner.id) return true;
    return (
      !book.hiddenFromProfile && this.canViewProfileContent(viewerId, owner, isApprovedFollower)
    );
  }

  /** A review, annotation or note of a book. */
  canViewItem(
    viewerId: ViewerId,
    owner: ProfileOwner,
    isApprovedFollower: boolean,
    item: { hiddenFromProfile: boolean; visibility: Visibility },
  ): boolean {
    if (viewerId === owner.id) return true;
    return (
      item.visibility === 'PUBLIC' && this.canViewBook(viewerId, owner, isApprovedFollower, item)
    );
  }

  /** The public review list of a work page: followers and the author get no exception. */
  canShowOnWorkPage(
    review: { visibility: Visibility; hiddenFromProfile: boolean },
    author: { profileVisibility: Visibility },
  ): boolean {
    return (
      review.visibility === 'PUBLIC' &&
      !review.hiddenFromProfile &&
      author.profileVisibility === 'PUBLIC'
    );
  }
}
