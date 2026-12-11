'use client';

import type { ProfileReview } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { focusRing } from '@/components/shell/nav';
import { EmptyState, ErrorState } from '@/components/verso';
import { CollapsibleText } from '@/features/annotations/CollapsibleText';
import { workHref } from '@/features/catalog/hrefs';
import { useLibraryFormat } from '@/features/library/library-format';
import { LibraryRating } from '@/features/library/LibraryRating';
import { cn } from '@/lib/utils';
import { ProfileBookCover } from './ProfileBookLink';
import { ProfileLoadMore } from './ProfileLoadMore';
import { RowsSkeleton } from './ProfileSkeleton';
import { useProfileReviews } from './use-profile';

/** The Reviews tab: public reviews, newest first. A spoiler review stays hidden until asked. */
export function ReviewsPanel({ username }: { username: string }) {
  const t = useTranslations('profile');
  const tCommon = useTranslations('common');
  const reviews = useProfileReviews(username, true);
  const items = reviews.data?.pages.flatMap((page) => page.items) ?? [];

  if (reviews.isPending) return <RowsSkeleton />;
  if (!reviews.data) {
    return (
      <ErrorState
        heading={t('tabErrorHeading')}
        description={t('tabErrorBody')}
        retryLabel={tCommon('retry')}
        onRetry={() => void reviews.refetch()}
      />
    );
  }
  if (items.length === 0) {
    return (
      <EmptyState
        heading={t('emptyReviewsHeading')}
        description={t('emptyReviewsBody')}
        headingLevel="h3"
      />
    );
  }

  return (
    <>
      <ul className="divide-y divide-border">
        {items.map((review) => (
          <li key={review.id} className="py-5 first:pt-0">
            <ReviewRow review={review} />
          </li>
        ))}
      </ul>
      <ProfileLoadMore
        hasMore={reviews.hasNextPage}
        loading={reviews.isFetchingNextPage}
        failed={reviews.isFetchNextPageError}
        onLoadMore={() => void reviews.fetchNextPage()}
      />
    </>
  );
}

function ReviewRow({ review }: { review: ProfileReview }) {
  const t = useTranslations('profile');
  const format = useLibraryFormat();
  const [shown, setShown] = useState(false);
  const hidden = review.containsSpoilers && !shown;

  return (
    <article aria-label={t('reviewOf', { title: review.book.title })} className="flex gap-4">
      <ProfileBookCover book={review.book} size="sm" className="w-12 md:w-16" />
      <div className="min-w-0 flex-1">
        <h3 className="font-serif text-xl leading-snug wrap-anywhere">
          <Link
            href={workHref(review.book.workRef)}
            className={cn('rounded-(--radius-chip) hover:underline', focusRing)}
          >
            {review.book.title}
          </Link>
        </h3>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-muted">
          <LibraryRating value={review.rating} />
          <time dateTime={review.createdAt}>{format.day(review.createdAt)}</time>
        </div>
        <div className="mt-3">
          {hidden ? (
            <p className="flex flex-wrap items-center gap-x-3 text-muted">
              {t('spoilers')}
              <button
                type="button"
                aria-expanded={false}
                onClick={() => setShown(true)}
                className={cn(
                  'inline-flex min-h-11 items-center text-sm font-medium text-accent underline-offset-4 hover:underline md:min-h-8',
                  focusRing,
                )}
              >
                {t('showSpoilers')}
              </button>
            </p>
          ) : (
            <CollapsibleText text={review.body} />
          )}
        </div>
      </div>
    </article>
  );
}
