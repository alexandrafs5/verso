'use client';

import type { LibraryDetail } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/verso';
import { AnnotationItem } from './AnnotationItem';
import { useAnnotations } from './use-annotations';

/** The Annotations tab of S8: highlights and bookmarks by position (SPEC 32). */
export function AnnotationsTab({ book }: { book: LibraryDetail }) {
  const t = useTranslations('annotations');
  const tTop = useTranslations('bookDetail');
  const annotations = useAnnotations(book.userBookId);
  const items = annotations.data?.pages.flatMap((page) => page.items) ?? [];

  if (annotations.isPending) {
    return (
      <>
        <p role="status" className="sr-only">
          {t('loading')}
        </p>
        <div aria-hidden="true" className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </>
    );
  }

  if (annotations.isError && items.length === 0) {
    return (
      <ErrorState
        heading={t('heading')}
        description={t('errorBody')}
        retryLabel={tTop('retry')}
        onRetry={() => void annotations.refetch()}
      />
    );
  }

  if (items.length === 0) {
    return <EmptyState headingLevel="h3" heading={t('empty')} description={t('emptyBody')} />;
  }

  return (
    <section aria-label={t('heading')}>
      <ul className="divide-y divide-border">
        {items.map((annotation) => (
          <li key={annotation.id}>
            <AnnotationItem annotation={annotation} />
          </li>
        ))}
      </ul>
      {annotations.hasNextPage ? (
        <div className="mt-4 flex justify-center">
          <Button
            variant="secondary"
            disabled={annotations.isFetchingNextPage}
            onClick={() => void annotations.fetchNextPage()}
          >
            {t('loadMore')}
          </Button>
        </div>
      ) : null}
      {annotations.isError ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {t('errorBody')}
        </p>
      ) : null}
    </section>
  );
}
