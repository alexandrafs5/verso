'use client';

import { type HiddenItem, pickCoverTone } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { focusRing } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { BookCover, EmptyState, ErrorState } from '@/components/verso';
import { LoadMore } from '@/features/library/LoadMore';
import { useCoverAlt } from '@/features/library/LibraryCard';
import { useAuthorLine } from '@/lib/use-author-line';
import { cn } from '@/lib/utils';
import { uniqueHidden, useHiddenBooks } from './use-hidden-books';
import { useShowOnProfile } from './use-show-on-profile';

/** The books hidden from the profile, each with "Show on profile" (SPEC 44). They link nowhere. */
export function HiddenBooks() {
  const t = useTranslations('privacyPage');
  const tCommon = useTranslations('common');
  const heading = useRef<HTMLHeadingElement>(null);
  const hidden = useHiddenBooks();
  const books = uniqueHidden(hidden.data?.pages ?? []);

  return (
    <section aria-labelledby="hidden-heading" className="mt-10">
      <h3
        id="hidden-heading"
        ref={heading}
        tabIndex={-1}
        className={cn(
          'rounded-(--radius-button) font-sans text-[15px] leading-normal font-medium',
          focusRing,
        )}
      >
        {t('hiddenHeading')}
      </h3>
      <p className="mt-1 mb-4 text-[13px] text-muted">{t('hiddenIntro')}</p>
      {hidden.isPending ? (
        <>
          <p role="status" className="sr-only">
            {t('hiddenLoading')}
          </p>
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex items-start gap-4 border-t border-border py-3">
              <Skeleton className="h-12 w-8" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-4 w-1/3" />
              </div>
            </div>
          ))}
        </>
      ) : !hidden.data ? (
        <ErrorState
          heading={t('hiddenErrorHeading')}
          description={t('hiddenErrorBody')}
          retryLabel={tCommon('retry')}
          onRetry={() => void hidden.refetch()}
        />
      ) : books.length === 0 && !hidden.hasNextPage ? (
        <EmptyState headingLevel="h3" heading={t('emptyHeading')} description={t('emptyBody')} />
      ) : (
        <>
          <ul aria-label={t('hiddenListLabel')}>
            {books.map((book) => (
              <li key={book.userBookId}>
                <HiddenRow book={book} headingRef={heading} />
              </li>
            ))}
          </ul>
          <LoadMore
            count={books.length}
            hasMore={hidden.hasNextPage}
            loading={hidden.isFetchingNextPage}
            failed={hidden.isFetchNextPageError}
            onLoadMore={() => void hidden.fetchNextPage()}
          />
        </>
      )}
    </section>
  );
}

function HiddenRow({
  book,
  headingRef,
}: {
  book: HiddenItem;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
}) {
  const t = useTranslations('privacyPage');
  const authorLine = useAuthorLine();
  const coverAlt = useCoverAlt();
  const show = useShowOnProfile();
  const pending = show.isPending;

  return (
    <div
      aria-busy={pending}
      className="flex flex-col gap-3 border-b border-border py-3.5 md:flex-row md:items-center md:gap-3.5"
    >
      <div className="flex min-w-0 flex-1 items-start gap-4">
        <BookCover
          size="sm"
          title={book.title}
          coverUrl={book.coverUrl}
          coverAlt={coverAlt(book)}
          tone={pickCoverTone(book.title)}
          className="w-8"
        />
        <div className="min-w-0">
          <p className="font-serif text-xl leading-snug break-words">{book.title}</p>
          <p className="text-[13px] break-words text-muted">{authorLine(book.authors)}</p>
        </div>
      </div>
      {/* `aria-disabled` keeps the focus while the request runs. */}
      <Button
        variant="secondary"
        size="sm"
        aria-label={t('showNamed', { title: book.title })}
        aria-disabled={pending}
        className={cn('self-start md:self-center', focusRing, pending && 'opacity-50')}
        onClick={() => {
          if (pending) return;
          // The row leaves the list: the heading keeps the keyboard user in place.
          show.mutate(book.userBookId, { onSuccess: () => headingRef.current?.focus() });
        }}
      >
        {t('showOnProfile')}
      </Button>
    </div>
  );
}
