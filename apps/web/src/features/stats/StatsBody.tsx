'use client';

import type { StatsResponse } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { GoalPanel } from './GoalPanel';
import { Headline } from './Headline';
import type { DateRange, StatsPeriod } from './stats-period';

type StatsBodyProps = {
  stats: StatsResponse;
  period: StatsPeriod;
  range: DateRange;
  today: string;
};

/** Everything under the period selector. */
export function StatsBody({ stats, today }: StatsBodyProps) {
  const t = useTranslations('stats');
  const empty = stats.totals.daysRead === 0 && stats.totals.booksFinished === 0;

  return (
    <>
      <Headline totals={stats.totals} />
      {stats.goal ? <GoalPanel goal={stats.goal} currentYear={Number(today.slice(0, 4))} /> : null}
      {empty ? <p className="text-muted">{t('emptyPeriod')}</p> : null}
    </>
  );
}
