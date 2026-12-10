'use client';

import type { HomeResponse } from '@verso/shared';
import { useFormatter, useTranslations } from 'next-intl';
import { HomeCard } from './HomeCard';

/** Pages read, books finished and pages per day of the current month. */
export function MonthCard({ month }: { month: HomeResponse['month'] }) {
  const t = useTranslations('home.month');
  const format = useFormatter();
  const stats = [
    ['pagesRead', month.pagesRead],
    ['booksFinished', month.booksFinished],
    ['avgPagesPerDay', month.avgPagesPerDay],
  ] as const;

  return (
    <HomeCard headingId="home-month" heading={t('heading')} className="md:col-span-2 lg:col-span-1">
      <dl className="grid grid-cols-3 gap-2">
        {stats.map(([key, value]) => (
          <div key={key} className="min-w-0">
            <dd className="font-serif text-2xl tabular-nums">{format.number(value)}</dd>
            <dt className="text-sm break-words text-muted">{t(key)}</dt>
          </div>
        ))}
      </dl>
    </HomeCard>
  );
}
