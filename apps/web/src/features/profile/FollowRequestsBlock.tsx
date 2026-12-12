'use client';

import type { FollowRequestItem } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/verso';
import { PersonLink } from './FollowRows';
import { useFollowRequests, useOwnerAction } from './use-profile';

/** Pending requests on top of the own Followers list: Accept and Decline (SPEC 43). */
export function FollowRequestsBlock({ username }: { username: string }) {
  const t = useTranslations('profile.list');
  const tCommon = useTranslations('common');
  const requests = useFollowRequests(true);
  const action = useOwnerAction(username);
  const busy =
    action.isPending && action.variables && 'requestId' in action.variables
      ? action.variables.requestId
      : null;

  if (requests.isPending) {
    return (
      <div aria-busy="true" className="grid gap-2">
        <p role="status" className="sr-only">
          {t('requestsLoading')}
        </p>
        <Skeleton className="h-12 w-full" />
      </div>
    );
  }
  if (requests.isError) {
    return (
      <ErrorState
        heading={t('requestsErrorHeading')}
        description={t('errorBody')}
        retryLabel={tCommon('retry')}
        onRetry={() => void requests.refetch()}
        className="py-4"
      />
    );
  }
  const items = requests.data.items;
  if (items.length === 0) return null;

  const run = (kind: 'accept' | 'decline', item: FollowRequestItem) => {
    if (action.isPending) return;
    action.mutate(
      { kind, requestId: item.requestId },
      { onError: () => toast.error(t('actionError')) },
    );
  };

  return (
    <section aria-labelledby="follow-requests-heading" className="mb-4 border-b border-border pb-4">
      <h3 id="follow-requests-heading" className="mb-1 text-sm font-medium text-muted">
        {t('requestsHeading')} ({items.length})
      </h3>
      <ul>
        {items.map((item) => (
          <li key={item.requestId} className="flex flex-wrap items-center gap-2">
            <PersonLink person={item} />
            <div className="flex gap-2">
              <Button
                size="sm"
                aria-disabled={busy === item.requestId}
                aria-label={t('acceptLabel', { name: item.name })}
                onClick={() => run('accept', item)}
              >
                {t('accept')}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                aria-disabled={busy === item.requestId}
                aria-label={t('declineLabel', { name: item.name })}
                onClick={() => run('decline', item)}
              >
                {t('decline')}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
