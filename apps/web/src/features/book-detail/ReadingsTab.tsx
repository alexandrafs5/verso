'use client';

import type { LibraryDetail, Reading } from '@verso/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/verso';
import { useLibraryFormat } from '@/features/library/library-format';
import { ReadingDatesDialog } from './ReadingDatesDialog';
import { useReadings } from './use-book-detail';

type Editing = { reading: Reading; opener: HTMLElement | null };

/** The Readings tab of S8: every read-through, newest first, with editable dates (SPEC 28). */
export function ReadingsTab({ book }: { book: LibraryDetail }) {
  const t = useTranslations('bookDetail.readings');
  const tTop = useTranslations('bookDetail');
  const format = useLibraryFormat();
  const locale = useLocale();
  const readings = useReadings(book.userBookId);
  const [editing, setEditing] = useState<Editing | null>(null);

  if (readings.isPending) {
    return (
      <div aria-hidden="true" className="space-y-3">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  if (readings.isError) {
    return (
      <ErrorState
        heading={t('heading')}
        description={t('errorBody')}
        retryLabel={tTop('retry')}
        onRetry={() => void readings.refetch()}
      />
    );
  }

  const { items } = readings.data;
  if (items.length === 0) {
    return <EmptyState headingLevel="h3" heading={t('empty')} description={t('emptyBody')} />;
  }

  const date = (value: string | null) => (value ? format.calendarDay(value) : t('dateUnknown'));

  const dates = (reading: Reading): string =>
    reading.state === 'FINISHED'
      ? t('range', { from: date(reading.startedOn), to: date(reading.finishedOn) })
      : t('started', { date: date(reading.startedOn) });

  const state = (reading: Reading): string => {
    if (reading.state === 'IN_PROGRESS') return t('inProgress');
    if (reading.state === 'FINISHED') return t('finished');
    return reading.currentPage !== null
      ? t('abandonedPages', { page: reading.currentPage })
      : t('abandonedPercent', {
          percent: new Intl.NumberFormat(locale, {
            style: 'percent',
            maximumFractionDigits: 0,
          }).format(reading.percentBp / 10_000),
        });
  };

  return (
    <section aria-label={t('heading')}>
      <ul className="divide-y divide-border">
        {items.map((reading) => (
          <li key={reading.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="font-medium">{t('title', { number: reading.number })}</p>
              <p className="text-sm text-muted">
                {dates(reading)} · {state(reading)}
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              aria-label={t('edit', { number: reading.number })}
              onClick={(event) => setEditing({ reading, opener: event.currentTarget })}
            >
              {t('editShort')}
            </Button>
          </li>
        ))}
      </ul>
      {editing ? (
        <ReadingDatesDialog
          reading={editing.reading}
          returnFocus={editing.opener}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </section>
  );
}
