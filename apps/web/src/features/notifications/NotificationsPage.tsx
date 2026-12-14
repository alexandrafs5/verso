'use client';

import { NOTIFICATIONS_PAGE_SIZE } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { BackButton } from '@/components/shell/BackButton';
import { Button } from '@/components/ui/button';
import { MarkAllReadButton } from './MarkAllReadButton';
import { NotificationList } from './NotificationList';
import { useNotifications } from './use-notifications';

/** S12, the full page: every notification, read and unread, 20 at a time (SPEC 48). */
export function NotificationsPage() {
  const t = useTranslations('notifications');
  const tCommon = useTranslations('common');
  const query = useNotifications(NOTIFICATIONS_PAGE_SIZE);

  return (
    <div className="mx-auto w-full max-w-[720px] px-4 py-6 md:px-10 md:py-10">
      <BackButton />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h1 className="font-serif text-[30px] leading-[1.15] font-medium">{t('title')}</h1>
        <MarkAllReadButton />
      </div>
      <div className="rounded-(--radius-card) border border-border bg-raised">
        <NotificationList query={query} />
      </div>
      <div role="status" className="sr-only">
        {query.isFetchingNextPage ? t('loadingMore') : ''}
      </div>
      {query.isFetchNextPageError ? (
        <p role="alert" className="mt-6 text-center text-sm text-danger">
          {t('loadMoreError')}
        </p>
      ) : null}
      {query.hasNextPage ? (
        <div className="mt-6 flex justify-center">
          <Button
            variant="secondary"
            aria-disabled={query.isFetchingNextPage}
            onClick={() => {
              if (!query.isFetchingNextPage) void query.fetchNextPage();
            }}
          >
            {query.isFetchingNextPage
              ? t('loadingMore')
              : query.isFetchNextPageError
                ? tCommon('retry')
                : t('loadMore')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
