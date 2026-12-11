'use client';

import type { StatsResponse } from '@verso/shared';
import { useLocale, useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/verso';
import { dayRows, monthRows } from './chart-rows';
import { ChartPanel } from './ChartPanel';
import { ColumnChart } from './charts';
import { fillDays } from './stats-period';
import { useCalendarDays } from './use-stats';

/** Pages per month, from the stats themselves. */
export function MonthlyPagesPanel({ months }: { months: StatsResponse['months'] }) {
  const t = useTranslations('stats.charts');
  const rows = monthRows(months, useLocale(), (month) => month.pages);
  return (
    <ChartPanel title={t('pagesPerMonth')} columns={[t('month'), t('pages')]} rows={rows}>
      <ColumnChart rows={rows} />
    </ChartPanel>
  );
}

/** Pages per day of a short range, from the reading calendar. */
export function DailyPagesPanel({ from, to }: { from: string; to: string }) {
  const t = useTranslations('stats');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const calendar = useCalendarDays({ from, to });

  if (calendar.isPending) return <Skeleton className="h-72 w-full" />;
  if (calendar.isError) {
    return (
      <ErrorState
        heading={t('errorTitle')}
        description={t('errorBody')}
        retryLabel={tCommon('retry')}
        onRetry={() => void calendar.refetch()}
      />
    );
  }

  const rows = dayRows(fillDays(from, to, calendar.days), locale);
  return (
    <ChartPanel
      title={t('charts.pagesPerDay')}
      columns={[t('charts.day'), t('charts.pages')]}
      rows={rows}
    >
      <ColumnChart rows={rows} />
    </ChartPanel>
  );
}
