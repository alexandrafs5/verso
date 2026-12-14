'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { focusRing } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/verso';
import { ExportLibrary } from '@/features/export/ExportLibrary';
import { LoadMore } from '@/features/library/LoadMore';
import { cn } from '@/lib/utils';
import { ArchivedRow } from './ArchivedRow';
import { uniqueArchived, useArchived } from './use-archived';
import { useFocusAfterRemoval } from './use-focus-after-removal';

/** S13 Settings, Data section: the Goodreads import, the export and the archived books. */
export function DataSettings() {
  const t = useTranslations('dataPage');
  const heading = useRef<HTMLHeadingElement>(null);

  return (
    <section aria-labelledby="data-heading">
      <h2 id="data-heading" className="font-serif text-[30px] leading-[1.15] font-medium">
        {t('title')}
      </h2>
      <h3 className="mt-7 font-sans text-[15px] leading-normal font-medium">
        {t('importHeading')}
      </h3>
      <p className="mt-1 mb-4 text-[13px] text-muted">{t('importBody')}</p>
      <Button asChild variant="secondary">
        <Link href="/import">{t('importLink')}</Link>
      </Button>
      <ExportLibrary />
      <h3
        ref={heading}
        tabIndex={-1}
        className={cn(
          'mt-7 rounded-(--radius-button) font-sans text-[15px] leading-normal font-medium',
          focusRing,
        )}
      >
        {t('archivedHeading')}
      </h3>
      <p className="mt-1 mb-4 text-[13px] text-muted">{t('intro')}</p>
      <ArchivedList heading={heading} />
    </section>
  );
}

function ArchivedList({ heading }: { heading: React.RefObject<HTMLHeadingElement | null> }) {
  const t = useTranslations('dataPage');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const archived = useArchived();
  const books = uniqueArchived(archived.data?.pages ?? []);
  const focus = useFocusAfterRemoval(books, heading);

  if (archived.isPending) {
    return (
      <>
        <p role="status" className="sr-only">
          {t('loading')}
        </p>
        {[0, 1, 2].map((row) => (
          <div key={row} className="flex items-start gap-4 border-t border-border py-3">
            <Skeleton className="h-18 w-12" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-4 w-1/4" />
            </div>
          </div>
        ))}
      </>
    );
  }
  // A failed refresh keeps the books already on screen.
  if (!archived.data) {
    return (
      <ErrorState
        heading={t('errorHeading')}
        description={t('errorBody')}
        retryLabel={tCommon('retry')}
        onRetry={() => void archived.refetch()}
      />
    );
  }

  return (
    <div ref={focus.root}>
      {books.length === 0 && !archived.hasNextPage ? (
        <EmptyState
          headingLevel="h3"
          heading={t('emptyHeading')}
          description={t('emptyBody')}
          action={{ label: t('goToLibrary'), onClick: () => router.push('/library') }}
        />
      ) : (
        <ul aria-label={t('listLabel')}>
          {books.map((book) => (
            <li key={book.userBookId} data-book={book.userBookId}>
              <ArchivedRow book={book} onLeaveStart={focus.remember} />
            </li>
          ))}
        </ul>
      )}
      <LoadMore
        count={books.length}
        hasMore={archived.hasNextPage}
        loading={archived.isFetchingNextPage}
        failed={archived.isFetchNextPageError}
        onLoadMore={() => void archived.fetchNextPage()}
      />
    </div>
  );
}
