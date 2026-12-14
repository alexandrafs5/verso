import { Suspense } from 'react';
import { SearchPage } from '@/features/search/SearchPage';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('search');

export default function SearchRoute() {
  return (
    <Suspense>
      <SearchPage />
    </Suspense>
  );
}
