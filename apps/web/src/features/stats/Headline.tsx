'use client';

import type { StatsResponse } from '@verso/shared';
import { useLocale, useTranslations } from 'next-intl';
import { HEADLINE_GRID } from './stats-layout';

/** The four headline numbers (DESIGN S10). */
export function Headline({ totals }: { totals: StatsResponse['totals'] }) {
  const t = useTranslations('stats.headline');
  const number = new Intl.NumberFormat(useLocale());
  const average = totals.avgPagesPerDay;
  const items = [
    ['booksFinished', number.format(totals.booksFinished)],
    ['pagesRead', number.format(totals.pagesRead)],
    ['avgPagesPerDay', average === null ? '—' : number.format(average)],
    ['longestStreak', t('days', { count: totals.longestStreak })],
  ] as const;

  return (
    <dl aria-label={t('label')} className={HEADLINE_GRID}>
      {items.map(([key, value]) => (
        <div
          key={key}
          className="flex min-w-0 flex-col-reverse justify-end rounded-(--radius-card) border border-border bg-surface px-4 py-5 md:px-6"
        >
          <dt className="mt-2.5 text-[13px] text-muted">{t(key)}</dt>
          <dd className="text-[30px] leading-none font-medium break-words tabular-nums md:text-[40px]">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
