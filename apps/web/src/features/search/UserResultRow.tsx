'use client';

import type { UserSearchItem } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { LockIcon } from '@/components/ui/icons';
import { ProfileAvatar } from '@/features/profile/ProfileAvatar';
import { cn } from '@/lib/utils';

/** The content of one user row: avatar, name, @username and the lock badge of a private profile. */
export function UserResultContent({
  user,
  avatarClassName,
}: {
  user: UserSearchItem;
  avatarClassName?: string;
}) {
  const t = useTranslations('search.users');
  const tp = useTranslations('profile');
  return (
    <>
      <ProfileAvatar
        name={user.name}
        image={user.image}
        className={cn('size-10 text-lg md:size-10', avatarClassName)}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-serif text-base text-foreground">{user.name}</span>
        <span className="block truncate text-xs text-muted">
          {tp('handle', { username: user.username })}
        </span>
      </span>
      {user.profileVisibility === 'PRIVATE' ? (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-(--radius-chip) border border-border px-2 py-0.5 text-xs text-muted">
          <LockIcon width={12} height={12} aria-hidden="true" />
          {t('private')}
        </span>
      ) : null}
    </>
  );
}
