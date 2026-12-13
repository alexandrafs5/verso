'use client';

import type { ImportJobDto } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { ProgressBar } from '@/components/verso';

export function ProgressStep({ job }: { job: ImportJobDto }) {
  const t = useTranslations('importPage.progress');
  const done = Math.min(job.processedRows, job.totalRows);

  return (
    <>
      <div className="mt-10 rounded-(--radius-card) border border-border bg-surface p-8">
        <p role="status" className="flex flex-wrap items-baseline gap-2.5 tabular-nums">
          <span className="text-[52px] leading-none font-medium">{done}</span>
          <span className="text-base text-muted">{t('count', { total: job.totalRows })}</span>
        </p>
        <ProgressBar
          valueBp={job.totalRows === 0 ? 0 : (done / job.totalRows) * 10000}
          label={t('bar')}
          className="mt-6"
        />
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <p className="text-sm text-muted">{t('leave')}</p>
        <Button asChild variant="secondary">
          <Link href="/home">{t('home')}</Link>
        </Button>
      </div>
    </>
  );
}
