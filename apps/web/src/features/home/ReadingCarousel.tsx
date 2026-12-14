'use client';

import type { HomeReadingItem } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { cn } from '@/lib/utils';
import { ReadingCard } from './ReadingCard';
import { SectionLabel } from './SectionLabel';

/** Section 1 of S1: a swipeable row of the books being read. */
export function ReadingCarousel({ books }: { books: HomeReadingItem[] }) {
  const t = useTranslations('home.reading');

  return (
    <section aria-labelledby="home-reading">
      <div className="mb-5 flex items-baseline justify-between">
        <SectionLabel id="home-reading">{t('heading')}</SectionLabel>
        {books.length > 0 ? (
          <span className="text-[13px] text-muted tabular-nums">
            {t('count', { count: books.length })}
          </span>
        ) : null}
      </div>
      {books.length === 0 ? (
        <div className="flex flex-col items-start gap-2 rounded-(--radius-card) border border-border bg-surface p-8">
          <p className="font-serif text-2xl">{t('empty')}</p>
          <Link
            href="/library?status=WANT_TO_READ"
            className={cn('text-accent-text underline-offset-4 hover:underline', focusRing)}
          >
            {t('emptyAction')}
          </Link>
        </div>
      ) : (
        // A scrollable region must take focus, or a keyboard cannot scroll it.
        <div
          role="region"
          aria-label={t('carousel')}
          tabIndex={0}
          className={cn('-mx-0.5 overflow-x-auto px-0.5 pt-1 pb-2.5', focusRing)}
        >
          <ul className="flex snap-x snap-mandatory gap-5 motion-reduce:snap-none">
            {books.map((book) => (
              <ReadingCard key={book.userBookId} book={book} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
