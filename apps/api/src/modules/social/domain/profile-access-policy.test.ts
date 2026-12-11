import { VISIBILITIES, type Visibility } from '@verso/shared';
import { describe, expect, it } from 'vitest';
import { ProfileAccessPolicy } from './profile-access-policy.js';

const policy = new ProfileAccessPolicy();
const owner = (profileVisibility: Visibility) => ({ id: 'owner', profileVisibility });

const viewers = [
  { viewer: 'owner', viewerId: 'owner', follows: false },
  { viewer: 'anonymous', viewerId: null, follows: false },
  // The flag means nothing without a viewer.
  { viewer: 'anonymous with a follow flag', viewerId: null, follows: true },
  { viewer: 'follower', viewerId: 'other', follows: true },
  { viewer: 'non-follower', viewerId: 'other', follows: false },
];

const seesContent = (viewer: string, profile: Visibility) =>
  viewer === 'owner' || profile === 'PUBLIC' || viewer === 'follower';

const cases = viewers.flatMap((v) => VISIBILITIES.map((profile) => ({ ...v, profile })));

describe('ProfileAccessPolicy', () => {
  it.each(cases)('$viewer on a $profile profile', ({ viewer, viewerId, follows, profile }) => {
    const args = [viewerId, owner(profile), follows] as const;
    const content = seesContent(viewer, profile);
    const isOwner = viewer === 'owner';

    expect(policy.canViewProfileContent(...args)).toBe(content);

    for (const hiddenFromProfile of [false, true]) {
      const book = isOwner || (content && !hiddenFromProfile);
      expect(policy.canViewBook(...args, { hiddenFromProfile })).toBe(book);

      for (const visibility of VISIBILITIES) {
        expect(policy.canViewItem(...args, { hiddenFromProfile, visibility })).toBe(
          isOwner || (book && visibility === 'PUBLIC'),
        );
      }
    }
  });

  const workPage = VISIBILITIES.flatMap((review) =>
    VISIBILITIES.flatMap((author) =>
      [false, true].map((hidden) => ({
        review,
        author,
        hidden,
        shown: review === 'PUBLIC' && author === 'PUBLIC' && !hidden,
      })),
    ),
  );

  it.each(workPage)(
    'work page: $review review, $author author, hidden $hidden',
    ({ review, author, hidden, shown }) => {
      expect(
        policy.canShowOnWorkPage(
          { visibility: review, hiddenFromProfile: hidden },
          { profileVisibility: author },
        ),
      ).toBe(shown);
    },
  );
});
