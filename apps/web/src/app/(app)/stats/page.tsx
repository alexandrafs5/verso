import { Suspense } from 'react';
import { StatsPage } from '@/features/stats/StatsPage';
import { StatsSkeleton } from '@/features/stats/StatsSkeleton';

export default function StatsRoute() {
  return (
    <Suspense fallback={<StatsSkeleton />}>
      <StatsPage />
    </Suspense>
  );
}
