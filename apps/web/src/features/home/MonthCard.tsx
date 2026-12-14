'use client';

import type { HomeResponse } from '@verso/shared';
import { useFormatter, useTranslations } from 'next-intl';
import { HomeCard } from './HomeCard';

/** Pages read, books finished and pages per day of the current month, one row each. */
export function MonthCard({ month }: { month: HomeResponse['month'] }) {
  const t = useTranslations('home.month');
  const format = useFormatter();
  const stats = [
    ['pagesRead', month.pagesRead],
    ['booksFinished', month.booksFinished],
    ['avgPagesPerDay', month.avgPagesPerDay],
  ] as const;

  return (
    <HomeCard headingId="home-month" heading={format.dateTime(new Date(), { month: 'long' })}>
      <dl className="mt-3.5 flex flex-col gap-2.5 tabular-nums">
        {stats.map(([key, value]) => (
          <div
            key={key}
            className="flex items-baseline justify-between gap-3 border-b border-border pb-2.5 last:border-b-0 last:pb-0"
          >
            <dt className="text-sm text-muted">{t(key)}</dt>
            <dd className="text-xl font-medium">{format.number(value)}</dd>
          </div>
        ))}
      </dl>
    </HomeCard>
  );
}
