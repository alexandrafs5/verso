'use client';

import type { StatsResponse } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { ProgressBar } from '@/components/verso';
import { cn } from '@/lib/utils';
import { PANEL, PANEL_TITLE } from './stats-layout';

type GoalPanelProps = {
  goal: NonNullable<StatsResponse['goal']>;
  currentYear: number;
};

/** The yearly goal of the chosen year. A past year without a goal shows nothing. */
export function GoalPanel({ goal, currentYear }: GoalPanelProps) {
  const t = useTranslations('stats.goal');
  const { year, target, finished } = goal;
  if (target === null && year !== currentYear) return null;

  return (
    <section aria-labelledby="stats-goal" className={PANEL}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <h2 id="stats-goal" className={PANEL_TITLE}>
          {t('heading')}
        </h2>
        {target === null ? (
          <Link
            href="/settings/goal"
            className={cn(
              '-my-3 inline-flex min-h-11 items-center text-accent-text underline-offset-4 hover:underline',
              focusRing,
            )}
          >
            {t('set')}
          </Link>
        ) : (
          <p className="text-muted tabular-nums">{t('progress', { finished, target })}</p>
        )}
      </div>
      {target === null ? null : (
        <ProgressBar
          className="mt-3.5"
          valueBp={Math.round((finished / target) * 10000)}
          label={t('barLabel', { year })}
        />
      )}
    </section>
  );
}
