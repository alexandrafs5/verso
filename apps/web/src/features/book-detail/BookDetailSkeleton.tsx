'use client';

import { useTranslations } from 'next-intl';
import { BackButton } from '@/components/shell/BackButton';
import { Skeleton } from '@/components/ui/skeleton';
import { BOOK_LAYOUT, BOOK_PAGE } from './book-detail-layout';

/** The page while the book loads: same blocks as the header, so nothing jumps. */
export function BookDetailSkeleton() {
  const t = useTranslations('bookDetail');
  return (
    <div className={BOOK_PAGE}>
      <p role="status" className="sr-only">
        {t('loading')}
      </p>
      <BackButton fallbackHref="/library" label={t('backLabel')} />
      <div aria-hidden="true" className={BOOK_LAYOUT}>
        <Skeleton className="mx-auto aspect-[2/3] w-48 md:mx-0 md:w-64" />
        <div className="space-y-4">
          <Skeleton className="h-10 w-3/4" />
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-11 w-40 md:pointer-fine:h-10" />
          <Skeleton className="h-[3px] w-full" />
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-8 w-2/3" />
        </div>
      </div>
      <div aria-hidden="true" className="mt-10 space-y-3">
        <Skeleton className="h-11 w-64" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    </div>
  );
}
