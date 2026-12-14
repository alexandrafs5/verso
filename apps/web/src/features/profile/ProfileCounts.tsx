'use client';

import type { ProfileHeader as Header } from '@verso/shared';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { focusRing } from '@/components/shell/nav';
import { useSession } from '@/lib/auth-client';
import { cn } from '@/lib/utils';
import { FollowListDialog } from './FollowListDialog';
import { type FollowListKind, parseProfileParams, profileSearchHref } from './profile-params';

const LINK =
  'inline-flex min-h-11 items-center rounded-(--radius-button) px-1 text-muted underline-offset-4 hover:text-foreground hover:underline md:pointer-fine:min-h-9';

/**
 * "N followers · N following · N books this year". The two counts open the list modal when the
 * viewer may read the profile; the modal lives in the URL as `?list=` (SPEC 43).
 */
export function ProfileCounts({ header }: { header: Header }) {
  const t = useTranslations('profile');
  const router = useRouter();
  const params = parseProfileParams(new URLSearchParams(useSearchParams().toString()));
  const opener = useRef<HTMLElement | null>(null);
  const { data: session } = useSession();
  // The lists need a session; a visitor reads plain numbers (SPEC 46).
  const interactive = header.canViewContent && Boolean(session?.user);

  const open = (list: FollowListKind) => (event: { currentTarget: HTMLElement }) => {
    opener.current = event.currentTarget;
    router.push(profileSearchHref(header.username, { ...params, list }), { scroll: false });
  };
  const close = () =>
    router.replace(profileSearchHref(header.username, { ...params, list: null }), {
      scroll: false,
    });

  const followers = t('followers', { count: header.followerCount });
  const following = t('followingCount', { count: header.followingCount });

  return (
    <>
      <p className="mt-3 flex flex-wrap items-center justify-center gap-x-2 text-sm text-muted md:justify-start">
        {interactive ? (
          <button type="button" className={cn(LINK, focusRing)} onClick={open('followers')}>
            {followers}
          </button>
        ) : (
          <span>{followers}</span>
        )}
        <span aria-hidden="true">·</span>
        {interactive ? (
          <button type="button" className={cn(LINK, focusRing)} onClick={open('following')}>
            {following}
          </button>
        ) : (
          <span>{following}</span>
        )}
        <span aria-hidden="true">·</span>
        <span>{t('booksThisYear', { count: header.booksReadThisYear })}</span>
      </p>
      {interactive && params.list ? (
        <FollowListDialog
          username={header.username}
          kind={params.list}
          isOwner={header.relationship === 'SELF'}
          opener={opener.current}
          onClose={close}
        />
      ) : null}
    </>
  );
}
