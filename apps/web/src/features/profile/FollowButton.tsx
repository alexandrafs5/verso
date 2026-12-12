'use client';

import type { ProfileHeader } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ChevronDownIcon } from '@/components/ui/icons';
import { useSession } from '@/lib/auth-client';
import { signInPath } from './profile-params';
import { useFollowChange } from './use-profile';

/**
 * Follow, request, requested (a click cancels) and following (a menu with Unfollow). Not shown on
 * the own profile.
 */
export function FollowButton({ header, confirmed }: { header: ProfileHeader; confirmed: boolean }) {
  const t = useTranslations('profile');
  const change = useFollowChange(header.username);
  const { data: session, isPending: sessionPending } = useSession();
  const pending = change.isPending;

  const run = (action: 'follow' | 'unfollow') => {
    if (pending) return;
    change.mutate(action, { onError: () => toast.error(t('followError')) });
  };

  // The server HTML is the visitor view: wait for the session, and for the real header when
  // there is one, so the owner never sees "Follow" (SPEC 46).
  if (sessionPending || header.relationship === 'SELF') return null;
  if (session?.user && !confirmed) return null;

  // A visitor signs in first and comes back here (SPEC 46).
  if (!session?.user) {
    return (
      <Button asChild>
        <Link href={signInPath(header.username)}>
          {header.profileVisibility === 'PRIVATE' ? t('requestToFollow') : t('follow')}
        </Link>
      </Button>
    );
  }

  if (header.relationship === 'FOLLOWING') {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="secondary" aria-disabled={pending}>
            {t('followingButton')}
            <ChevronDownIcon aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => run('unfollow')}>{t('unfollow')}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  if (header.relationship === 'REQUESTED') {
    return (
      <Button variant="secondary" aria-disabled={pending} onClick={() => run('unfollow')}>
        {t('requested')}
        <span className="sr-only">. {t('cancelRequestHint')}</span>
      </Button>
    );
  }

  return (
    <Button aria-disabled={pending} onClick={() => run('follow')}>
      {header.profileVisibility === 'PRIVATE' ? t('requestToFollow') : t('follow')}
    </Button>
  );
}
