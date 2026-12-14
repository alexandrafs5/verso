'use client';

import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import type { NotificationListResponse } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/verso';
import { cn } from '@/lib/utils';
import { NotificationRow } from './NotificationRow';

type NotificationListProps = {
  query: UseInfiniteQueryResult<InfiniteData<NotificationListResponse>>;
  onNavigate?: () => void;
  /** Tighter empty and error states, for the dropdown. */
  compact?: boolean;
};

/** The rows with their loading, empty and error states. Paging is left to the caller. */
export function NotificationList({ query, onNavigate, compact = false }: NotificationListProps) {
  const t = useTranslations('notifications');
  const tCommon = useTranslations('common');
  const stateClass = compact ? 'py-8 md:py-8' : undefined;

  if (query.isPending) {
    return (
      <div aria-busy="true">
        <p role="status" className="sr-only">
          {t('loading')}
        </p>
        {[0, 1, 2].map((row) => (
          <div key={row} className="flex items-center gap-3 border-b border-border px-4 py-3">
            <Skeleton className="size-11 rounded-(--radius-round)" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/4" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  // A failed refresh keeps the rows already on screen.
  if (!query.data) {
    return (
      <ErrorState
        heading={t('errorHeading')}
        description={t('errorBody')}
        retryLabel={tCommon('retry')}
        onRetry={() => void query.refetch()}
        className={stateClass}
      />
    );
  }

  const seen = new Set<string>();
  const items = query.data.pages
    .flatMap((page) => page.items)
    .filter((item) => !seen.has(item.id) && seen.add(item.id));

  if (items.length === 0) {
    return (
      <EmptyState
        headingLevel="h3"
        heading={t('emptyHeading')}
        description={t('emptyBody')}
        className={cn(stateClass)}
      />
    );
  }
  return (
    <ul aria-label={t('listLabel')}>
      {items.map((item) => (
        <NotificationRow key={item.id} item={item} {...(onNavigate ? { onNavigate } : {})} />
      ))}
    </ul>
  );
}
