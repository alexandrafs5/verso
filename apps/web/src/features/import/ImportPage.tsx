'use client';

import type { ImportJobDto } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState, ProgressBar } from '@/components/verso';
import { MappingStep } from './MappingStep';
import { ProgressStep } from './ProgressStep';
import { SummaryStep } from './SummaryStep';
import { UploadStep } from './UploadStep';
import { useLatestImport } from './use-import';

type StepName = 'upload' | 'mapping' | 'progress' | 'summary';
const STEPS: StepName[] = ['upload', 'mapping', 'progress', 'summary'];

/** The step follows the latest job, unless the user asked to start over (SPEC 56). */
function stepOf(job: ImportJobDto | null, restart: boolean): StepName {
  if (!job || restart || job.status === 'FAILED') return 'upload';
  if (job.status === 'AWAITING_MAPPING') return 'mapping';
  return job.status === 'COMPLETED' ? 'summary' : 'progress';
}

/** S15: import from Goodreads. */
export function ImportPage() {
  const t = useTranslations('importPage');
  const tCommon = useTranslations('common');
  const latest = useLatestImport();
  const [restart, setRestart] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const job = latest.data?.job ?? null;
  const step = stepOf(job, restart);
  const shown = useRef<StepName | null>(null);
  const loaded = latest.data !== undefined;

  // A step change moves the focus to its title; the first render leaves it alone.
  useEffect(() => {
    if (!loaded) return;
    if (shown.current !== null && shown.current !== step) heading.current?.focus();
    shown.current = step;
  }, [step, loaded]);

  if (latest.isPending) {
    return (
      <div className="mx-auto flex max-w-[760px] flex-col gap-4">
        <p role="status" className="sr-only">
          {t('loading')}
        </p>
        <Skeleton className="h-4 w-56" />
        <Skeleton className="h-10 w-3/4" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }
  // A failed poll keeps the last numbers on screen.
  if (!latest.data) {
    return (
      <ErrorState
        heading={t('errorHeading')}
        description={t('errorBody')}
        retryLabel={tCommon('retry')}
        onRetry={() => void latest.refetch()}
      />
    );
  }

  const number = STEPS.indexOf(step) + 1;
  return (
    <div className="mx-auto max-w-[760px]">
      <p className="flex justify-between gap-4 text-[13px] text-muted">
        <span>{t('title')}</span>
        <span className="tabular-nums">{t('stepOf', { step: number })}</span>
      </p>
      <ProgressBar
        valueBp={(number / STEPS.length) * 10000}
        label={t('stepProgress')}
        className="mt-2.5"
      />
      <h1 ref={heading} tabIndex={-1} className="mt-8 break-words outline-none">
        {t(`headings.${step}`)}
      </h1>
      <p className="mt-2 max-w-[560px] text-[15px] text-muted">{t(`subs.${step}`)}</p>

      {step === 'upload' ? (
        <UploadStep
          failed={job?.status === 'FAILED' && !restart}
          onUploaded={() => setRestart(false)}
        />
      ) : null}
      {step === 'mapping' && job ? (
        <MappingStep key={job.id} job={job} onBack={() => setRestart(true)} />
      ) : null}
      {step === 'progress' && job ? <ProgressStep job={job} /> : null}
      {step === 'summary' && job ? (
        <SummaryStep key={job.id} job={job} onRestart={() => setRestart(true)} />
      ) : null}
    </div>
  );
}
