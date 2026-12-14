'use client';

import type { HomeResponse } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { goalPace } from './home-format';
import { focusRing } from '@/components/shell/nav';
import { ProgressBar } from '@/components/verso';
import { cn } from '@/lib/utils';
import { HomeCard } from './HomeCard';

/** "12 of 30 books" with a bar and a note, or a link to set a goal. */
export function GoalCard({ goal }: { goal: HomeResponse['goal'] }) {
  const t = useTranslations('home.goal');
  const note = (finished: number, target: number, year: number) => {
    if (finished >= target) return t('reached');
    const pace = goalPace(new Date(), year);
    if (pace === null) return t('toGo', { count: target - finished });
    const text = t('toGoIn', { count: target - finished, days: pace.daysLeft });
    return finished / target >= pace.elapsed ? `${text} · ${t('onTrack')}` : text;
  };

  return (
    <HomeCard
      headingId="home-goal"
      heading={goal.target === null ? t('heading') : t('headingYear', { year: goal.year })}
    >
      {goal.target === null ? (
        <Link
          href="/settings/goal"
          className={cn(
            'mt-3 text-accent-text underline-offset-4 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center',
            focusRing,
          )}
        >
          {t('set')}
        </Link>
      ) : (
        <>
          <p className="mt-3 flex items-baseline gap-2">
            <span className="text-[40px] leading-none font-medium tabular-nums">
              {goal.finished}
            </span>
            <span className="text-base text-muted">{t('of', { target: goal.target })}</span>
          </p>
          <ProgressBar
            className="mt-6"
            valueBp={Math.min(10000, Math.round((goal.finished / goal.target) * 10000))}
            label={t('barLabel', { year: goal.year })}
          />
          <p className="mt-2.5 text-[13px] text-muted">
            {note(goal.finished, goal.target, goal.year)}
          </p>
        </>
      )}
    </HomeCard>
  );
}
