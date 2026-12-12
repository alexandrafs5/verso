'use client';

import type { ProfileHeader as Header } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { FollowButton } from './FollowButton';
import { ProfileAvatar } from './ProfileAvatar';
import { ProfileCounts } from './ProfileCounts';

/** Avatar, name, bio, the three numbers and the follow button (DESIGN S11). */
export function ProfileHeader({ header }: { header: Header }) {
  const t = useTranslations('profile');

  return (
    <header className="flex flex-col items-center gap-5 text-center md:flex-row md:items-start md:gap-8 md:text-left">
      <ProfileAvatar name={header.name} image={header.image} />
      <div className="min-w-0 flex-1">
        <h1 className="font-serif text-[34px] leading-tight wrap-anywhere md:text-[40px]">
          {header.name}
        </h1>
        <p className="text-muted wrap-anywhere">{t('handle', { username: header.username })}</p>
        {header.bio ? (
          <p className="mt-3 max-w-[60ch] break-words whitespace-pre-wrap">{header.bio}</p>
        ) : null}
        <ProfileCounts header={header} />
      </div>
      <FollowButton header={header} />
    </header>
  );
}
