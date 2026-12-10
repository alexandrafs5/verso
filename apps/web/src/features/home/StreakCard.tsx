'use client';

import type { Streak } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useLibraryFormat } from '@/features/library/library-format';
import { cn } from '@/lib/utils';
import { HomeCard } from './HomeCard';

/** Streak number and the last 7 days, oldest first, today last. */
export function StreakCard({ streak }: { streak: Streak }) {
  const t = useTranslations('home.streak');
  const format = useLibraryFormat();

  return (
    <HomeCard headingId="home-streak" heading={t('heading')}>
      <p className="font-serif text-4xl leading-none tabular-nums">
        {t('days', { count: streak.current })}
      </p>
      <ul aria-label={t('marks')} className="flex gap-2">
        {streak.last7.map((day) => (
          <li key={day.date} className="flex">
            <span
              aria-hidden="true"
              className={cn(
                'size-4 rounded-full border border-brass',
                day.read ? 'bg-brass' : 'bg-transparent',
              )}
            />
            <span className="sr-only">
              {t(day.read ? 'read' : 'notRead', { date: format.calendarDay(day.date) })}
            </span>
          </li>
        ))}
      </ul>
    </HomeCard>
  );
}
