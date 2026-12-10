'use client';

import type { HomeReadingItem } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { cn } from '@/lib/utils';
import { ReadingCard } from './ReadingCard';

/** Section 1 of S1: a swipeable row of the books being read. */
export function ReadingCarousel({ books }: { books: HomeReadingItem[] }) {
  const t = useTranslations('home.reading');

  return (
    <section aria-labelledby="home-reading" className="mt-8">
      <h2 id="home-reading" className="mb-3">
        {t('heading')}
      </h2>
      {books.length === 0 ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-muted">{t('empty')}</p>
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
          className={cn('-mx-1 overflow-x-auto px-1 pb-2', focusRing)}
        >
          <ul className="flex snap-x snap-mandatory gap-4 motion-reduce:snap-none">
            {books.map((book) => (
              <ReadingCard key={book.userBookId} book={book} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
