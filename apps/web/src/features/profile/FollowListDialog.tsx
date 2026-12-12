'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/verso';
import { FULL_SCREEN_ON_MOBILE } from '@/features/annotations/dialog-layout';
import { cn } from '@/lib/utils';
import { FollowRequestsBlock } from './FollowRequestsBlock';
import { PersonLink } from './FollowRows';
import type { FollowListKind } from './profile-params';
import { useFollowList, useOwnerAction } from './use-profile';

type FollowListDialogProps = {
  username: string;
  kind: FollowListKind;
  /** The own profile: requests and Remove show on Followers. */
  isOwner: boolean;
  onClose: () => void;
  /** Where the focus goes back to. */
  opener: HTMLElement | null;
};

/** The Followers or Following modal of a profile (SPEC 43, DESIGN S11). */
export function FollowListDialog({
  username,
  kind,
  isOwner,
  onClose,
  opener,
}: FollowListDialogProps) {
  const t = useTranslations('profile.list');
  const tCommon = useTranslations('common');
  const list = useFollowList(username, kind, true);
  const action = useOwnerAction(username);
  const [confirming, setConfirming] = useState<string | null>(null);
  const canRemove = isOwner && kind === 'followers';
  const people = list.data?.pages.flatMap((page) => page.items) ?? [];
  const removing =
    action.isPending && action.variables?.kind === 'remove' ? action.variables.userId : null;

  const remove = (userId: string) => {
    if (action.isPending) return;
    action.mutate(
      { kind: 'remove', userId },
      {
        onSuccess: () => setConfirming(null),
        onError: () => toast.error(t('actionError')),
      },
    );
  };

  function body() {
    if (list.isPending) {
      return (
        <div aria-busy="true" className="grid gap-3">
          <p role="status" className="sr-only">
            {t('loading')}
          </p>
          {[0, 1, 2, 3].map((key) => (
            <Skeleton key={key} className="h-12 w-full" />
          ))}
        </div>
      );
    }
    if (list.isError && people.length === 0) {
      return (
        <ErrorState
          heading={t('errorHeading')}
          description={t('errorBody')}
          retryLabel={tCommon('retry')}
          onRetry={() => void list.refetch()}
          className="py-6"
        />
      );
    }
    if (people.length === 0) {
      return (
        <EmptyState
          heading={kind === 'followers' ? t('emptyFollowers') : t('emptyFollowing')}
          description={kind === 'followers' ? t('emptyFollowersBody') : t('emptyFollowingBody')}
          headingLevel="h3"
          className="py-6"
        />
      );
    }
    return (
      <>
        <ul>
          {people.map((person) => (
            <li key={person.id} className="flex flex-wrap items-center gap-2">
              <PersonLink person={person} />
              {canRemove ? (
                confirming === person.id ? (
                  <div
                    role="group"
                    aria-label={t('removeConfirm', { name: person.name })}
                    className="flex w-full flex-wrap items-center gap-2 pb-2"
                  >
                    <p className="flex-1 text-sm">{t('removeConfirm', { name: person.name })}</p>
                    <Button
                      size="sm"
                      aria-disabled={removing === person.id}
                      onClick={() => remove(person.id)}
                    >
                      {t('removeConfirmYes')}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setConfirming(null)}>
                      {t('removeConfirmNo')}
                    </Button>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-label={t('removeLabel', { name: person.name })}
                    onClick={() => setConfirming(person.id)}
                  >
                    {t('remove')}
                  </Button>
                )
              ) : null}
            </li>
          ))}
        </ul>
        {list.isFetchNextPageError ? (
          <p role="alert" className="mt-3 text-center text-sm text-danger">
            {t('loadMoreError')}
          </p>
        ) : null}
        {list.hasNextPage ? (
          <div className="mt-3 flex justify-center">
            <Button
              variant="secondary"
              aria-disabled={list.isFetchingNextPage}
              onClick={() => {
                if (!list.isFetchingNextPage) void list.fetchNextPage();
              }}
            >
              {list.isFetchingNextPage ? t('loadingMore') : t('loadMore')}
            </Button>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={tCommon('close')}
        className={cn('max-w-lg content-start', FULL_SCREEN_ON_MOBILE)}
        onCloseAutoFocus={(event) => {
          if (opener?.isConnected) {
            event.preventDefault();
            opener.focus();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {kind === 'followers' ? t('followersTitle') : t('followingTitle')}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {kind === 'followers' ? t('followersTitle') : t('followingTitle')}
          </DialogDescription>
        </DialogHeader>
        <div>
          {canRemove ? <FollowRequestsBlock username={username} /> : null}
          {body()}
        </div>
      </DialogContent>
    </Dialog>
  );
}
