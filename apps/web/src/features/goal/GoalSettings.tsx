'use client';

import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/verso';
import { goalPace } from '@/features/home/home-format';
import { useMe } from '@/features/me/use-me';
import { currentYearIn } from '@/lib/time-zone';
import { cn } from '@/lib/utils';
import { goalHint, parseGoalDraft } from './goal-hint';
import { useGoal, useSaveGoal } from './use-goal';

const FIELD_ID = 'goal-books';
const HINT_ID = `${FIELD_ID}-hint`;

/** S13 Settings, Yearly goal section (SPEC 30). */
export function GoalSettings() {
  const t = useTranslations('goalPage');
  const me = useMe();
  const year = me.data ? currentYearIn(me.data.settings.timeZone) : null;

  return (
    <section aria-labelledby="goal-heading">
      <h2 id="goal-heading" className="font-serif text-[30px] leading-[1.15] font-medium">
        {t('title')}
      </h2>
      <p className="mt-1.5 mb-7 text-[15px] leading-normal text-muted">
        {year === null ? '\u00a0' : t('intro', { year })}
      </p>
      {year === null ? <GoalFallback error={me.isError} onRetry={() => void me.refetch()} /> : null}
      {year === null ? null : <GoalForm year={year} />}
    </section>
  );
}

function GoalFallback({ error, onRetry }: { error: boolean; onRetry: () => void }) {
  const t = useTranslations('goalPage');
  const tCommon = useTranslations('common');
  if (error) {
    return (
      <ErrorState
        heading={t('errorHeading')}
        description={t('errorBody')}
        retryLabel={tCommon('retry')}
        onRetry={onRetry}
      />
    );
  }
  return <GoalSkeleton />;
}

function GoalSkeleton() {
  const t = useTranslations('goalPage');
  return (
    <div>
      <p role="status" className="sr-only">
        {t('loading')}
      </p>
      <Skeleton className="h-[57px] w-55" />
      <Skeleton className="mt-3.5 mb-6 h-5 w-72 max-w-full" />
      <Skeleton className="h-11 w-28" />
    </div>
  );
}

function GoalForm({ year }: { year: number }) {
  const t = useTranslations('goalPage');
  const tCommon = useTranslations('common');
  const goal = useGoal(year);
  const save = useSaveGoal(year);
  // Null until the reader types: the field then shows the saved target.
  const [typed, setTyped] = useState<string | null>(null);

  if (goal.isPending) return <GoalSkeleton />;
  // A failed refresh keeps the goal already on screen.
  if (!goal.data) {
    return (
      <ErrorState
        heading={t('errorHeading')}
        description={t('errorBody')}
        retryLabel={tCommon('retry')}
        onRetry={() => void goal.refetch()}
      />
    );
  }

  const saved = goal.data.targetBooks;
  const draft = typed ?? (saved === null ? '' : String(saved));
  const target = parseGoalDraft(draft);
  const invalid = draft.trim() !== '' && target === null;
  const hint = goalHint(target, goal.data.finished, goalPace(new Date(), year)?.daysLeft ?? null);
  const canSave = target !== null && target !== saved && !save.isPending;

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canSave || target === null) return;
    save.mutate(target, {
      onSuccess: () => {
        setTyped(null);
        toast.success(t('saved'));
      },
    });
  }

  const hintText = invalid
    ? t('invalid')
    : hint.kind === 'empty'
      ? t('hint.empty')
      : hint.kind === 'reached'
        ? t('hint.reached', { count: hint.count })
        : hint.kind === 'toGo'
          ? t('hint.toGo', { count: hint.count })
          : t('hint.pace', { count: hint.count, days: hint.days });

  return (
    <form noValidate onSubmit={onSubmit}>
      <div className="flex max-w-55 items-baseline gap-3 border-b border-brass pb-1.5">
        <input
          id={FIELD_ID}
          type="number"
          inputMode="numeric"
          min={1}
          max={999}
          step={1}
          value={draft}
          aria-label={t('inputLabel')}
          aria-invalid={invalid || undefined}
          aria-describedby={HINT_ID}
          onChange={(event) => {
            setTyped(event.target.value);
            save.reset();
          }}
          className="w-full min-w-0 bg-transparent text-[52px] leading-[1.1] font-medium text-foreground tabular-nums outline-none"
        />
        <span className="text-[15px] text-muted">{t('unit')}</span>
      </div>
      <p
        id={HINT_ID}
        aria-live="polite"
        className={cn(
          'mt-3.5 mb-6 text-sm leading-normal tabular-nums',
          invalid ? 'text-danger' : 'text-muted',
        )}
      >
        {hintText}
      </p>
      {save.isError ? (
        <p role="alert" className="mb-4 text-sm text-danger">
          {t('saveFailed')}
        </p>
      ) : null}
      <Button type="submit" disabled={!canSave} className="h-[42px] px-[18px] md:h-[42px]">
        {t('save')}
      </Button>
    </form>
  );
}
