import { Suspense } from 'react';
import { StatsPage } from '@/features/stats/StatsPage';
import { StatsSkeleton } from '@/features/stats/StatsSkeleton';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('stats');

export default function StatsRoute() {
  return (
    <Suspense fallback={<StatsSkeleton />}>
      <StatsPage />
    </Suspense>
  );
}
