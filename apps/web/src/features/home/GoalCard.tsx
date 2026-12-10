'use client';

import type { HomeResponse } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { ProgressBar } from '@/components/verso';
import { cn } from '@/lib/utils';
import { HomeCard } from './HomeCard';

/** "12 of 30 books" with a bar, or a link to set a goal. */
export function GoalCard({ goal }: { goal: HomeResponse['goal'] }) {
  const t = useTranslations('home.goal');

  return (
    <HomeCard headingId="home-goal" heading={t('heading')}>
      {goal.target === null ? (
        // Settings has no goal section until M5.6.
        <Link
          href="/settings"
          className={cn('text-accent-text underline-offset-4 hover:underline', focusRing)}
        >
          {t('set')}
        </Link>
      ) : (
        <>
          <p className="font-serif text-2xl tabular-nums">
            {t('progress', { finished: goal.finished, target: goal.target })}
          </p>
          <ProgressBar
            valueBp={Math.min(10000, Math.round((goal.finished / goal.target) * 10000))}
            label={t('barLabel', { year: goal.year })}
          />
        </>
      )}
    </HomeCard>
  );
}
