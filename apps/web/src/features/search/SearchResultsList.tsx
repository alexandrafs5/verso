'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/verso';
import { ApiError } from '@/lib/api-client';
import { SearchResultRow } from './SearchResultRow';
import { flattenSearchPages, useSearchBooks } from './use-search-books';

export const MANUAL_ADD_HREF = '/books/new';

export function ManualAddLink() {
  const t = useTranslations('search.page');
  return (
    <p className="mt-5 flex flex-wrap items-center justify-center gap-x-1 text-sm text-muted">
      {t('manualAddHint')}
      <Link
        href={MANUAL_ADD_HREF}
        className="inline-flex min-h-11 items-center font-medium text-accent-text hover:underline md:min-h-0"
      >
        {t('manualAddLink')}
      </Link>
    </p>
  );
}

function SkeletonRows() {
  return (
    <ul aria-hidden="true" className="divide-y divide-border border-b border-border">
      {Array.from({ length: 6 }, (_, i) => (
        <li key={i} className="md:flex md:items-center md:gap-4">
          <div className="flex items-center gap-4 py-4 md:flex-1">
            <Skeleton className="aspect-[2/3] w-12 shrink-0" />
            <div className="flex-1 space-y-2 pt-1">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-4 w-1/4" />
            </div>
          </div>
          {/* The add to library control. */}
          <div className="pb-4 pl-16 md:pb-0 md:pl-0">
            <Skeleton className="h-11 w-44 md:h-9 md:w-40" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The one tab of the results, as in the design (the Users tab arrives with the social phase). */
function BooksTab({ count }: { count?: string }) {
  const t = useTranslations('search.page');
  return (
    <div className="mb-1 flex gap-7 border-b border-border">
      <span className="-mb-px flex gap-1.5 border-b border-brass pb-3 text-sm font-medium">
        {t('heading')}
        {count === undefined ? null : <span className="font-normal text-muted">{count}</span>}
      </span>
    </div>
  );
}

function errorBody(error: unknown, t: (key: 'rateLimited' | 'errorBody') => string): string {
  return error instanceof ApiError && error.status === 429 ? t('rateLimited') : t('errorBody');
}

/** `q` may be absent for a genre-only search (SPEC 18). */
export function SearchResultsList({ q, genre }: { q?: string; genre?: string }) {
  const t = useTranslations('search.page');
  const ts = useTranslations('search');
  const query = useSearchBooks({ q: q ?? '', genre, minLength: 1 });
  const label = q ?? genre ?? '';
  // The folded 1-edition tail (SPEC 17) opens with the same button that loads the next page.
  const [foldOpen, setFoldOpen] = useState(false);
  useEffect(() => {
    setFoldOpen(false);
  }, [q, genre]);

  if (query.isPending) {
    return (
      <div>
        <BooksTab />
        <SkeletonRows />
      </div>
    );
  }

  if (query.isError && !query.data) {
    return (
      <ErrorState
        heading={t('errorHeading')}
        description={errorBody(query.error, t)}
        retryLabel={ts('retry')}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const { items, moreMatches } = flattenSearchPages(query.data?.pages);

  if (items.length === 0 && moreMatches.length === 0) {
    return (
      <div>
        <BooksTab count="0" />
        <p role="status" className="sr-only">
          {ts('noMatch', { query: label })}
        </p>
        <div className="mx-auto max-w-[600px] py-12 text-center">
          <h2 className="font-serif text-[26px] leading-tight">
            {ts('noMatch', { query: label })}
          </h2>
          <p className="mt-1.5 text-[15px] text-muted">{ts('noMatchHint')}</p>
        </div>
        <ManualAddLink />
      </div>
    );
  }

  const loadMoreFailed = query.isFetchNextPageError;
  const foldHidden = !foldOpen && moreMatches.length > 0;
  const rows = foldOpen ? [...items, ...moreMatches] : items;
  const canLoadMore = foldHidden || query.hasNextPage;

  return (
    <div>
      <BooksTab count={`${items.length}${query.hasNextPage ? '+' : ''}`} />
      <ul className="divide-y divide-border border-b border-border">
        {rows.map((work, index) => (
          // Not the ref: adding a book changes it, and the row must keep its focus.
          <SearchResultRow key={`${index}-${work.title}`} work={work} />
        ))}
      </ul>
      <div role="status" className="sr-only">
        {query.isFetchingNextPage ? t('loadingMore') : t('resultsLoaded', { count: rows.length })}
      </div>
      {loadMoreFailed ? (
        <p role="alert" className="mt-4 text-center text-sm text-danger">
          {t('loadMoreError')}
        </p>
      ) : null}
      {canLoadMore ? (
        <div className="mt-4 flex justify-center">
          {/* aria-disabled keeps keyboard focus while the request runs. */}
          <Button
            variant="secondary"
            aria-disabled={query.isFetchingNextPage}
            onClick={() => {
              if (query.isFetchingNextPage) return;
              if (foldHidden) setFoldOpen(true);
              if (query.hasNextPage) void query.fetchNextPage();
            }}
          >
            {query.isFetchingNextPage
              ? t('loadingMore')
              : loadMoreFailed
                ? ts('retry')
                : t('loadMore')}
          </Button>
        </div>
      ) : null}
      <ManualAddLink />
    </div>
  );
}
