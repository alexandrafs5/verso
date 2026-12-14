'use client';

import type { ImportJobDto } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { ReviewList } from './ReviewList';

type SummaryStepProps = { job: ImportJobDto; onRestart: () => void };

export function SummaryStep({ job, onRestart }: SummaryStepProps) {
  const t = useTranslations('importPage.summary');

  return (
    <>
      <dl className="mt-8 grid max-w-[480px] grid-cols-2 gap-5">
        <Figure label={t('imported')} value={job.importedCount} />
        <Figure label={t('needReview')} value={job.needsReviewCount} />
      </dl>
      {job.skippedCount > 0 && !job.reviewExpired ? (
        <p className="mt-3 text-sm text-muted">{t('skipped', { count: job.skippedCount })}</p>
      ) : null}
      {job.reviewExpired ? (
        <p className="mt-8 text-[15px] text-muted">{t('expired')}</p>
      ) : (
        <ReviewList jobId={job.id} />
      )}
      <div className="mt-8 flex flex-wrap gap-2">
        <Button asChild>
          <Link href="/library">{t('toLibrary')}</Link>
        </Button>
        <Button variant="secondary" onClick={onRestart}>
          {t('another')}
        </Button>
      </div>
    </>
  );
}

function Figure({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col rounded-(--radius-card) border border-border bg-surface px-6 py-5">
      <dt className="order-2 mt-2.5 text-[13px] text-muted">{label}</dt>
      <dd className="text-[40px] leading-none font-medium tabular-nums">{value}</dd>
    </div>
  );
}
