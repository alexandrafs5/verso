'use client';

import type { FollowListItem } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { cn } from '@/lib/utils';
import { ProfileAvatar } from './ProfileAvatar';
import { profileHref } from './profile-params';

/** Avatar, name and @username. The row links to the profile. */
export function PersonLink({ person }: { person: FollowListItem }) {
  const t = useTranslations('profile');
  return (
    <Link
      href={profileHref(person.username)}
      aria-label={t('list.profileLink', { name: person.name })}
      className={cn(
        'flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-(--radius-card) py-1',
        focusRing,
      )}
    >
      <ProfileAvatar
        name={person.name}
        image={person.image}
        className="size-11 text-xl md:size-11"
      />
      <span className="min-w-0">
        <span className="block font-serif text-[17px] leading-snug wrap-anywhere">
          {person.name}
        </span>
        <span className="block text-[13px] wrap-anywhere text-muted">
          {t('handle', { username: person.username })}
        </span>
      </span>
    </Link>
  );
}
