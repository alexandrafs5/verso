'use client';

import type { HomeResponse } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { ProgressBar } from '@/components/verso';
import { cn } from '@/lib/utils';
import { HomeCard } from './HomeCard';

/** "12 of 30 books" with a bar and a note, or a link to set a goal. */
export function GoalCard({ goal }: { goal: HomeResponse['goal'] }) {
  const t = useTranslations('home.goal');

  return (
    <HomeCard headingId="home-goal" heading={t('heading')}>
      {goal.target === null ? (
        // Settings has no goal section until M5.6.
        <Link
          href="/settings"
          className={cn('mt-3 text-accent-text underline-offset-4 hover:underline', focusRing)}
        >
          {t('set')}
        </Link>
      ) : (
        <>
          <p className="mt-3 flex items-baseline gap-2">
            <span className="text-4xl leading-none font-medium tabular-nums">{goal.finished}</span>
            <span className="text-base text-muted">{t('of', { target: goal.target })}</span>
          </p>
          <ProgressBar
            className="mt-6"
            valueBp={Math.min(10000, Math.round((goal.finished / goal.target) * 10000))}
            label={t('barLabel', { year: goal.year })}
          />
          <p className="mt-2.5 text-sm text-muted">
            {goal.finished >= goal.target
              ? t('reached')
              : t('toGo', { count: goal.target - goal.finished })}
          </p>
        </>
      )}
    </HomeCard>
  );
}
