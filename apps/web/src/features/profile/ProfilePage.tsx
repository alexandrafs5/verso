'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { EmptyState, ErrorState } from '@/components/verso';
import type { ProfileHeader as Header } from '@verso/shared';
import { ApiError } from '@/lib/api-client';
import { FavoritesRow } from './FavoritesRow';
import { PrivateNotice } from './PrivateNotice';
import { ProfileHeader } from './ProfileHeader';
import { ProfileSkeleton } from './ProfileSkeleton';
import { ProfileTabs } from './ProfileTabs';
import { useProfile } from './use-profile';

/** S11 Profile, own and others' (SPEC 42). */
export function ProfilePage({
  username,
  initialHeader,
}: {
  username: string;
  /** The visitor view the server rendered (SPEC 46). */
  initialHeader?: Header;
}) {
  const t = useTranslations('profile');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const profile = useProfile(username, initialHeader);

  if (profile.isPending) return <ProfileSkeleton label={t('loading')} />;

  if (profile.isError) {
    if (profile.error instanceof ApiError && profile.error.status === 404) {
      return (
        <EmptyState
          heading={t('notFoundHeading')}
          description={t('notFoundBody')}
          action={{ label: t('goHome'), onClick: () => router.push('/home') }}
        />
      );
    }
    return (
      <ErrorState
        heading={t('errorHeading')}
        description={t('errorBody')}
        retryLabel={tCommon('retry')}
        onRetry={() => void profile.refetch()}
      />
    );
  }

  const header = profile.data;
  return (
    <div className="w-full">
      <ProfileHeader header={header} confirmed={profile.dataUpdatedAt > 0} />
      {header.canViewContent ? (
        <>
          <FavoritesRow
            username={header.username}
            favorites={header.favorites}
            isOwner={header.relationship === 'SELF'}
          />
          <ProfileTabs username={header.username} />
        </>
      ) : (
        <PrivateNotice />
      )}
    </div>
  );
}
