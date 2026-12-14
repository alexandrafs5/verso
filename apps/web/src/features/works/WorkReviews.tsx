'use client';

import type { WorkReview } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/verso';
import { useLibraryFormat } from '@/features/library/library-format';
import { LibraryRating } from '@/features/library/LibraryRating';
import { ProfileAvatar } from '@/features/profile/ProfileAvatar';
import { ProfileLoadMore } from '@/features/profile/ProfileLoadMore';
import { profileHref } from '@/features/profile/profile-params';
import { SpoilerGatedText } from '@/features/reviews/SpoilerGatedText';
import { cn } from '@/lib/utils';
import { useWorkReviews } from './use-work-reviews';

function ReviewsSkeleton() {
  return (
    <ul aria-hidden="true" className="divide-y divide-border">
      {Array.from({ length: 3 }, (_, i) => (
        <li key={i} className="flex gap-4 py-5 first:pt-0">
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-1/3" />
            <Skeleton className="h-4 w-1/4" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** S3: the public reviews of the work, from public profiles only (SPEC 45). */
export function WorkReviews({ workRef }: { workRef: string }) {
  const t = useTranslations('work.reviews');
  const tCommon = useTranslations('common');
  const reviews = useWorkReviews(workRef);
  const items = reviews.data?.pages.flatMap((page) => page.items) ?? [];

  let body;
  if (reviews.isPending) {
    body = (
      <>
        <p role="status" className="sr-only">
          {t('loading')}
        </p>
        <ReviewsSkeleton />
      </>
    );
  } else if (!reviews.data) {
    body = (
      <ErrorState
        heading={t('errorHeading')}
        description={t('errorBody')}
        retryLabel={tCommon('retry')}
        onRetry={() => void reviews.refetch()}
      />
    );
  } else if (items.length === 0) {
    body = (
      <EmptyState heading={t('emptyHeading')} description={t('emptyBody')} headingLevel="h3" />
    );
  } else {
    body = (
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

  return (
    <section aria-labelledby="work-reviews-heading" className="mt-12 md:mt-16">
      <h2 id="work-reviews-heading" className="mb-6 font-serif text-2xl">
        {t('heading')}
      </h2>
      {body}
    </section>
  );
}

function ReviewRow({ review }: { review: WorkReview }) {
  const t = useTranslations('work.reviews');
  const format = useLibraryFormat();
  const { author } = review;

  return (
    <article aria-label={t('reviewBy', { name: author.name })} className="flex gap-4">
      <ProfileAvatar
        name={author.name}
        image={author.image}
        className="size-10 text-lg md:size-10"
      />
      <div className="min-w-0 flex-1">
        <h3 className="font-serif text-lg leading-snug wrap-anywhere">
          <Link
            href={profileHref(author.username)}
            className={cn('rounded-(--radius-chip) hover:underline', focusRing)}
          >
            {author.name}
          </Link>
        </h3>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-muted">
          <LibraryRating value={review.rating} />
          <time dateTime={review.createdAt}>{format.day(review.createdAt)}</time>
        </div>
        <div className="mt-3">
          <SpoilerGatedText text={review.body} containsSpoilers={review.containsSpoilers} />
        </div>
      </div>
    </article>
  );
}
