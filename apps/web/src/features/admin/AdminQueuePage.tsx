'use client';

import { pickCoverTone, type AdminManualBookItem } from '@verso/shared';
import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { BookCover, EmptyState, ErrorState } from '@/components/verso';
import { useAuthorLine } from '@/lib/use-author-line';
import { cn } from '@/lib/utils';
import { AdminGate } from './AdminGate';
import { useAdminManualBooks } from './use-admin-manual-books';

export const adminBookHref = (workRef: string) =>
  `/admin/manual-books/${encodeURIComponent(workRef)}`;

function QueueRow({ item }: { item: AdminManualBookItem }) {
  const t = useTranslations('admin');
  const format = useFormatter();
  const authorLine = useAuthorLine();
  const creator = item.creator ? (item.creator.username ?? item.creator.name) : t('unknownReader');

  return (
    <li className="flex items-center gap-4 border-b border-border px-4 py-4 last:border-b-0">
      <BookCover
        size="sm"
        title={item.title}
        author={item.authors[0]}
        coverUrl={item.coverUrl}
        coverAlt={t('coverAlt', { title: item.title })}
        tone={pickCoverTone(item.title)}
        className="w-12 shrink-0"
      />
      <div className="min-w-0 flex-1">
        <p className="font-serif text-[20px] leading-[1.15] font-medium break-words">
          {item.title}
        </p>
        <p className="mt-0.5 text-[13px] break-words text-muted">{authorLine(item.authors)}</p>
        <p className="mt-0.5 text-[13px] break-words text-muted">
          {[
            t('addedBy', { name: creator }),
            format.dateTime(new Date(item.createdAt), { dateStyle: 'medium' }),
            t('userCount', { count: item.userCount }),
          ].join(' · ')}
        </p>
      </div>
      <Button asChild variant="secondary" size="sm" className="shrink-0">
        <Link
          href={adminBookHref(item.workRef)}
          aria-label={t('reviewBook', { title: item.title })}
          className={cn(focusRing)}
        >
          {t('review')}
        </Link>
      </Button>
    </li>
  );
}

function QueueBody() {
  const t = useTranslations('admin');
  const tCommon = useTranslations('common');
  const query = useAdminManualBooks();

  if (query.isPending) {
    return (
      <div aria-busy="true">
        <p role="status" className="sr-only">
          {t('loading')}
        </p>
        {[0, 1, 2].map((row) => (
          <div key={row} className="flex items-center gap-4 border-b border-border px-4 py-4">
            <Skeleton className="h-[72px] w-12" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (query.isError) {
    return (
      <ErrorState
        heading={t('errorTitle')}
        description={t('errorBody')}
        retryLabel={tCommon('retry')}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (query.data.items.length === 0) {
    return <EmptyState heading={t('emptyTitle')} description={t('emptyBody')} />;
  }
  return (
    <ul aria-label={t('queueLabel')}>
      {query.data.items.map((item) => (
        <QueueRow key={item.workRef} item={item} />
      ))}
    </ul>
  );
}

/** S16, the list: manual books waiting for review, oldest first (SPEC 51). */
export function AdminQueuePage() {
  const t = useTranslations('admin');
  return (
    <AdminGate>
      <div className="mx-auto w-full max-w-[880px] px-4 py-6 md:px-10 md:py-10">
        <h1 className="font-serif text-[30px] leading-[1.15] font-medium">{t('title')}</h1>
        <p className="mt-2 mb-6 text-[15px] text-muted">{t('intro')}</p>
        <div className="rounded-(--radius-card) border border-border bg-raised">
          <QueueBody />
        </div>
      </div>
    </AdminGate>
  );
}
