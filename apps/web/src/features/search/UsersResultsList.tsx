'use client';

import { USER_SEARCH_MIN } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/verso';
import { profileHref } from '@/features/profile/profile-params';
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { parseUserQuery, useSearchUsers } from './use-search-users';
import { UserResultContent } from './UserResultRow';

function SkeletonRows() {
  return (
    <ul aria-hidden="true" className="divide-y divide-border border-b border-border">
      {Array.from({ length: 5 }, (_, i) => (
        <li key={i} className="flex items-center gap-3 py-3">
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-1/4" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The Users tab of S2 (SPEC 44): rows linking to the profiles, "Load more", and every state. */
export function UsersResultsList({ q }: { q: string }) {
  const t = useTranslations('search.users');
  const ts = useTranslations('search');
  const tp = useTranslations('search.page');
  const query = useSearchUsers({ q });
  const valid = parseUserQuery(q) !== null;

  if (!valid) {
    return (
      <p role="status" className="py-12 text-center text-[15px] text-muted">
        {t('tooShort', { min: USER_SEARCH_MIN })}
      </p>
    );
  }

  if (query.isPending) return <SkeletonRows />;

  if (query.isError && !query.data) {
    const limited = query.error instanceof ApiError && query.error.status === 429;
    return (
      <ErrorState
        heading={t('errorHeading')}
        description={limited ? tp('rateLimited') : tp('errorBody')}
        retryLabel={ts('retry')}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const users = query.data?.pages.flatMap((page) => page.items) ?? [];

  if (users.length === 0) {
    return (
      <div className="mx-auto max-w-[600px] py-12 text-center">
        <h2 className="font-serif text-[26px] leading-tight">{t('noMatch', { query: q })}</h2>
        <p className="mt-1.5 text-[15px] text-muted">{t('noMatchHint')}</p>
      </div>
    );
  }

  const loadMoreFailed = query.isFetchNextPageError;
  return (
    <div>
      <ul aria-label={t('listLabel')} className="divide-y divide-border border-b border-border">
        {users.map((user) => (
          <li key={user.id}>
            <Link
              href={profileHref(user.username)}
              className={cn('flex min-h-14 items-center gap-3 py-2', focusRing)}
            >
              <UserResultContent user={user} />
            </Link>
          </li>
        ))}
      </ul>
      <div role="status" className="sr-only">
        {query.isFetchingNextPage ? tp('loadingMore') : t('resultsLoaded', { count: users.length })}
      </div>
      {loadMoreFailed ? (
        <p role="alert" className="mt-4 text-center text-sm text-danger">
          {tp('loadMoreError')}
        </p>
      ) : null}
      {query.hasNextPage ? (
        <div className="mt-4 flex justify-center">
          <Button
            variant="secondary"
            aria-disabled={query.isFetchingNextPage}
            onClick={() => {
              if (!query.isFetchingNextPage) void query.fetchNextPage();
            }}
          >
            {query.isFetchingNextPage
              ? tp('loadingMore')
              : loadMoreFailed
                ? ts('retry')
                : tp('loadMore')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
