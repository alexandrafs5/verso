'use client';

import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';
import { HEADLINE_GRID, PANEL_GRID, STATS_PAGE } from './stats-layout';

/** Tiles and panels while the numbers load; sized like the real thing. */
export function StatsBodySkeleton({ withGoal = false }: { withGoal?: boolean }) {
  const t = useTranslations('stats');
  return (
    <div aria-busy="true" className={STATS_PAGE}>
      <p role="status" className="sr-only">
        {t('loading')}
      </p>
      <div className={HEADLINE_GRID}>
        {[0, 1, 2, 3].map((key) => (
          <Skeleton key={key} className="h-[104px] w-full" />
        ))}
      </div>
      {withGoal ? <Skeleton className="h-[78px] w-full" /> : null}
      <div className={PANEL_GRID}>
        <Skeleton className="h-72 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    </div>
  );
}

export function StatsSkeleton() {
  return (
    <div className={STATS_PAGE}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-11 w-full max-w-80" />
      </div>
      <Skeleton className="h-[66px] w-40" />
      <StatsBodySkeleton withGoal />
    </div>
  );
}
