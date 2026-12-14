import { Suspense } from 'react';
import { LibraryLoading } from '@/features/library/LibraryLoading';
import { LibraryPage } from '@/features/library/LibraryPage';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('library');

export default function LibraryRoute() {
  return (
    <Suspense fallback={<LibraryLoading />}>
      <LibraryPage />
    </Suspense>
  );
}
