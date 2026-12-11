'use client';

import type { ProfileHeader } from '@verso/shared';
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
import { useFollowChange } from './use-profile';

/**
 * Follow, request, requested (a click cancels) and following (a menu with Unfollow). Not shown on
 * the own profile.
 */
export function FollowButton({ header }: { header: ProfileHeader }) {
  const t = useTranslations('profile');
  const change = useFollowChange(header.username);
  const pending = change.isPending;

  const run = (action: 'follow' | 'unfollow') => {
    if (pending) return;
    change.mutate(action, { onError: () => toast.error(t('followError')) });
  };

  if (header.relationship === 'SELF') return null;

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
