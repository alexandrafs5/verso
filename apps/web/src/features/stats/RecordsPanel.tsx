'use client';

import type { StatsRecords } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { focusRing } from '@/components/shell/nav';
import { RatingDisplay } from '@/components/verso';
import { useLibraryFormat } from '@/features/library/library-format';
import { cn } from '@/lib/utils';
import { PANEL, PANEL_TITLE } from './stats-layout';

/** The longest book, the fastest read and the highest rated one. */
export function RecordsPanel({ records }: { records: StatsRecords }) {
  const t = useTranslations('stats.records');
  const tRating = useTranslations('rating');
  const format = useLibraryFormat();
  const { longestBook, fastestRead, highestRated } = records;

  const rows: [string, StatsRecords[keyof StatsRecords], ReactNode][] = [
    [t('longestBook'), longestBook, longestBook && t('pages', { count: longestBook.pageCount })],
    [
      t('fastestRead'),
      fastestRead,
      fastestRead && t('pagesPerDay', { count: fastestRead.pagesPerDay }),
    ],
    [
      t('highestRated'),
      highestRated,
      highestRated && format.ratingStyle ? (
        <RatingDisplay
          value={highestRated.rating}
          style={format.ratingStyle}
          formatted={format.rating(highestRated.rating, format.ratingStyle)}
          emptyLabel={tRating('empty')}
        />
      ) : null,
    ],
  ];

  return (
    <section aria-labelledby="stats-records" className={PANEL}>
      <h2 id="stats-records" className={PANEL_TITLE}>
        {t('heading')}
      </h2>
      <dl className="mt-3">
        {rows.map(([label, book, value]) => (
          <div key={label} className="border-b border-border py-3 last:border-b-0">
            <dt className="text-xs tracking-[0.08em] text-muted uppercase">{label}</dt>
            <dd className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3">
              {book ? (
                <>
                  <BookTitle userBookId={book.userBookId} title={book.title} />
                  <span className="text-sm text-muted tabular-nums">{value}</span>
                </>
              ) : (
                <>
                  <span aria-hidden="true" className="text-muted">
                    —
                  </span>
                  <span className="sr-only">{t('none')}</span>
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** An archived book has no page to link to. */
function BookTitle({ userBookId, title }: { userBookId: string | null; title: string }) {
  const style = 'min-w-0 font-serif text-[21px] leading-snug wrap-anywhere';
  if (userBookId === null) return <span className={style}>{title}</span>;
  return (
    <Link
      href={`/library/${userBookId}`}
      className={cn(
        style,
        'flex min-h-11 items-center underline-offset-4 hover:text-accent-text hover:underline',
        focusRing,
      )}
    >
      {title}
    </Link>
  );
}
