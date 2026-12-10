'use client';

import type { Streak } from '@verso/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useLibraryFormat } from '@/features/library/library-format';
import { cn } from '@/lib/utils';
import { HomeCard } from './HomeCard';

/** Streak number and the last 7 days with their weekday letter, oldest first, today last. */
export function StreakCard({ streak }: { streak: Streak }) {
  const t = useTranslations('home.streak');
  const locale = useLocale();
  const format = useLibraryFormat();
  const letter = (date: string) =>
    new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' }).format(
      new Date(`${date}T00:00:00Z`),
    );

  return (
    <HomeCard headingId="home-streak" heading={t('heading')}>
      <p className="mt-3 flex items-baseline gap-2">
        <span className="text-[40px] leading-none font-medium tabular-nums">{streak.current}</span>
        <span className="text-base text-muted">{t('unit', { count: streak.current })}</span>
      </p>
      <ul aria-label={t('marks')} className="mt-5 flex gap-2.5">
        {streak.last7.map((day, index) => (
          <li key={day.date} className="flex flex-col items-center gap-1.5">
            <span
              aria-hidden="true"
              className={cn(
                'size-3 rounded-full border border-brass',
                day.read ? 'bg-brass' : 'bg-transparent',
              )}
            />
            <span
              aria-hidden="true"
              className={cn(
                'text-[11px]',
                index === streak.last7.length - 1 ? 'text-foreground' : 'text-muted',
              )}
            >
              {letter(day.date)}
            </span>
            <span className="sr-only">
              {t(day.read ? 'read' : 'notRead', { date: format.calendarDay(day.date) })}
            </span>
          </li>
        ))}
      </ul>
    </HomeCard>
  );
}
