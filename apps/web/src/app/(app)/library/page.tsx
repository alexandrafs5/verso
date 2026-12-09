import { Suspense } from 'react';
import { LibraryLoading } from '@/features/library/LibraryLoading';
import { LibraryPage } from '@/features/library/LibraryPage';

export default function LibraryRoute() {
  return (
    <Suspense fallback={<LibraryLoading />}>
      <LibraryPage />
    </Suspense>
  );
}
