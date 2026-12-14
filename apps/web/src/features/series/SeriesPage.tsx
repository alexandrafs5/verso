'use client';

import { pickCoverTone, type SeriesDetail } from '@verso/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useFormatter, useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { BookCover, EmptyState, ErrorState, ProgressBar } from '@/components/verso';
import { Skeleton } from '@/components/ui/skeleton';
import { BackButton } from '@/components/shell/BackButton';
import { isCatalogNotFound, isRateLimited } from '@/features/catalog/catalog-errors';
import { authorHref, workHref } from '@/features/catalog/hrefs';
import { LibraryControl } from '@/features/library/LibraryControl';
import { cn } from '@/lib/utils';
import { useSeries } from './use-series';
import { useDocumentTitle } from '@/lib/use-document-title';

// The shell already pads and centers the content (max 1200px).
const PAGE = 'mx-auto w-full max-w-[880px]';

function SeriesSkeleton() {
  return (
    <div className={PAGE}>
      <BackButton />
      <div aria-hidden="true">
        <Skeleton className="h-10 w-1/2" />
        {/* "You've read N of M", with the same spacing as the loaded page. */}
        <Skeleton className="mt-2 h-6.5 w-40" />
        <ul className="mt-9 divide-y divide-border border-y border-border">
          {Array.from({ length: 5 }, (_, i) => (
            <li key={i} className="md:flex md:items-center md:gap-4">
              <div className="flex items-center gap-4 py-4 md:flex-1">
                <Skeleton className="h-6 w-10 shrink-0" />
                <Skeleton className="aspect-[2/3] w-11 shrink-0" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="h-4 w-1/4" />
                </div>
              </div>
              <div className="pb-4 pl-[100px] md:pb-0 md:pl-0">
                <Skeleton className="h-11 w-44 md:pointer-fine:h-9 md:w-40" />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function SeriesWorks({ works }: { works: SeriesDetail['works'] }) {
  const t = useTranslations('series');
  const format = useFormatter();

  if (works.length === 0) {
    return <EmptyState heading={t('worksEmpty')} description={t('worksEmptyHint')} />;
  }

  return (
    <ol className="divide-y divide-border border-y border-border">
      {works.map((work, index) => (
        // Not the ref: adding a book changes it, and the row must keep its focus.
        <li key={`${index}-${work.title}`}>
          {/* The highlight covers the whole row, control included. */}
          <div className="md:flex md:items-center md:gap-4">
            <Link
              href={workHref(work.ref)}
              className={cn(
                'flex items-center gap-4 rounded-(--radius-card) py-4 md:min-w-0 md:flex-1',
                focusRing,
              )}
            >
              {/* Reserve the number column so rows without a position stay aligned. */}
              <span className="w-10 shrink-0 font-serif text-2xl font-medium text-tobacco italic">
                {work.position === null ? null : format.number(work.position)}
              </span>
              <BookCover
                size="sm"
                title={work.title}
                coverUrl={work.coverUrl}
                coverAlt={t('coverAlt', { title: work.title })}
                tone={pickCoverTone(work.title)}
                className="w-11"
              />
              <span className="min-w-0 flex-1">
                <span className="block font-serif text-[22px] leading-[1.15] font-medium break-words text-foreground">
                  {work.title}
                </span>
                {work.firstPublishYear === null ? null : (
                  <span className="mt-[3px] block text-[13px] text-muted">
                    {work.firstPublishYear}
                  </span>
                )}
              </span>
            </Link>
            {/* Beside the link, never inside it. On phones under the text (past the cover), or
                further left on narrow ones so it fits. */}
            <div className="pb-4 pl-[100px] md:shrink-0 md:pb-0 md:pl-0">
              <LibraryControl
                workRef={work.ref}
                title={work.title}
                libraryStatus={work.libraryStatus}
                compact
              />
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

function SeriesView({ seriesId }: { seriesId: string }) {
  const t = useTranslations('series');
  const router = useRouter();
  const series = useSeries(seriesId);
  useDocumentTitle(series.data?.name);

  if (series.isPending) return <SeriesSkeleton />;

  if (series.isError) {
    if (isCatalogNotFound(series.error)) {
      return (
        <div className={PAGE}>
          <BackButton />
          <EmptyState
            heading={t('notFoundHeading')}
            description={t('notFoundBody')}
            action={{ label: t('searchAgain'), onClick: () => router.push('/search') }}
          />
        </div>
      );
    }
    return (
      <div className={PAGE}>
        <BackButton />
        <ErrorState
          heading={t('errorHeading')}
          description={isRateLimited(series.error) ? t('rateLimited') : t('errorBody')}
          retryLabel={t('retry')}
          onRetry={() => void series.refetch()}
        />
      </div>
    );
  }

  // A reread in progress still counts: the book has been read once.
  const readCount = series.isSuccess
    ? series.data.works.filter((work) => (work.libraryStatus?.readCount ?? 0) > 0).length
    : 0;
  const total = series.isSuccess ? series.data.works.length : 0;
  const author = series.isSuccess ? (series.data.works[0]?.authors[0] ?? null) : null;

  return (
    <div className={PAGE}>
      <BackButton />
      <p className="font-sans text-[13px] font-semibold tracking-[0.08em] text-muted uppercase">
        {t('label')}
      </p>
      <h1 className="mt-2 font-serif text-4xl leading-[1.05] font-medium text-balance break-words md:text-[56px] md:leading-[1.05]">
        {series.data.name}
      </h1>
      {author ? (
        <Link
          href={authorHref(author.ref)}
          className={cn(
            'mt-2 inline-block rounded-sm text-[17px] text-foreground pointer-coarse:py-2.5 underline decoration-border underline-offset-4 hover:decoration-foreground',
            focusRing,
          )}
        >
          {author.name}
        </Link>
      ) : null}
      {series.data.works.length > 0 ? (
        <div className="mt-6 max-w-[360px]">
          <p className="mb-2.5 text-sm">{t('readProgress', { count: readCount, total })}</p>
          <ProgressBar
            valueBp={Math.round((readCount / total) * 10000)}
            label={t('readProgress', { count: readCount, total })}
          />
        </div>
      ) : null}
      <section aria-label={t('worksHeading')} className="mt-9">
        <SeriesWorks works={series.data.works} />
      </section>
    </div>
  );
}

/** S6. Remounts per id so the state of one series never leaks into the next. */
export function SeriesPage({ seriesId }: { seriesId: string }) {
  return <SeriesView key={seriesId} seriesId={seriesId} />;
}
