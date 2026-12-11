'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { EmptyState, ErrorState } from '@/components/verso';
import { useMe } from '@/features/me/use-me';
import { PeriodFields, PeriodSelector } from './PeriodSelector';
import { STATS_PAGE } from './stats-layout';
import {
  localToday,
  parsePeriod,
  periodHref,
  periodRange,
  type StatsPeriod,
  yearOptions,
} from './stats-period';
import { StatsBody } from './StatsBody';
import { StatsBodySkeleton, StatsSkeleton } from './StatsSkeleton';
import { useStats } from './use-stats';

/** S10 Stats (SPEC 37). The URL holds the period. */
export function StatsPage() {
  const t = useTranslations('stats');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const search = useSearchParams();
  const today = localToday(useMe().data?.settings.timeZone ?? 'UTC');
  const period = parsePeriod(new URLSearchParams(search.toString()), today);
  const range = periodRange(period);
  // All time tells a new reader apart and gives the years of the dropdown.
  const everything = useStats({});
  const stats = useStats(range);

  const error = (retry: () => unknown) => (
    <ErrorState
      heading={t('errorTitle')}
      description={t('errorBody')}
      retryLabel={tCommon('retry')}
      onRetry={() => void retry()}
    />
  );

  if (everything.isPending) return <StatsSkeleton />;
  if (!everything.data) {
    // Both requests usually fail together, so Retry repeats both.
    return error(() => Promise.all([everything.refetch(), range && stats.refetch()]));
  }

  const { totals } = everything.data;
  if (totals.booksFinished === 0 && totals.daysRead === 0) {
    return (
      <div className={STATS_PAGE}>
        <h1>{t('title')}</h1>
        <EmptyState
          heading={t('emptyHeading')}
          description={t('emptyBody')}
          action={{ label: t('emptyAction'), onClick: () => router.push('/library') }}
        />
      </div>
    );
  }

  const selected =
    period.kind === 'year'
      ? period.year
      : period.kind === 'month'
        ? Number(period.month.slice(0, 4))
        : undefined;
  const controls = {
    period,
    today,
    years: yearOptions(everything.data, today, selected),
    // A change of period replaces the history entry: Back leaves the screen.
    onChange: (next: StatsPeriod) => router.replace(periodHref(next, today), { scroll: false }),
  };

  function body() {
    if (range === null) return null;
    if (!stats.data) {
      if (stats.isError) return error(stats.refetch);
      return <StatsBodySkeleton withGoal={period.kind === 'year'} />;
    }
    return <StatsBody stats={stats.data} period={period} range={range} today={today} />;
  }

  return (
    <div className={STATS_PAGE}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1>{t('title')}</h1>
        <PeriodSelector {...controls} />
      </div>
      <PeriodFields {...controls} />
      {body()}
    </div>
  );
}
