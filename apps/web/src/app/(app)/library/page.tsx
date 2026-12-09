import { Suspense } from 'react';
import { LIBRARY_PAGE } from '@/features/library/library-layout';
import { LibraryPage } from '@/features/library/LibraryPage';
import { LibrarySkeleton } from '@/features/library/LibrarySkeleton';

export default function LibraryRoute() {
  return (
    <Suspense
      fallback={
        <div className={LIBRARY_PAGE}>
          <LibrarySkeleton />
        </div>
      }
    >
      <LibraryPage />
    </Suspense>
  );
}
