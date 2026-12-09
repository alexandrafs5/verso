'use client';

import { useTranslations } from 'next-intl';
import { BackButton } from '@/components/shell/BackButton';
import { LIBRARY_PAGE } from './library-layout';
import { LibrarySkeleton } from './LibrarySkeleton';

/** The whole page while it loads, for the route fallback and for the first request alike. */
export function LibraryLoading() {
  const t = useTranslations('libraryPage');

  return (
    <div className={LIBRARY_PAGE}>
      <p role="status" className="sr-only">
        {t('loading')}
      </p>
      <BackButton className="mb-4" />
      <LibrarySkeleton />
    </div>
  );
}
