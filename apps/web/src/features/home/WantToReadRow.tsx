'use client';

import { type HomeResponse, pickCoverTone } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { BookCover } from '@/components/verso';
import { workHref } from '@/features/catalog/hrefs';
import { useCoverAlt } from '@/features/library/LibraryCard';
import { cn } from '@/lib/utils';

const LINK = cn('text-accent-text underline-offset-4 hover:underline', focusRing);

/** A row of covers to pick the next book from. */
export function WantToReadRow({ want }: { want: HomeResponse['wantToRead'] }) {
  const t = useTranslations('home.want');
  const coverAlt = useCoverAlt();

  return (
    <section aria-labelledby="home-want" className="mt-8">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 id="home-want">{t('heading')}</h2>
        {want.total > 0 ? (
          <Link href="/library?status=WANT_TO_READ" className={LINK}>
            {t('seeAll')}
          </Link>
        ) : null}
      </div>
      {want.items.length === 0 ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-muted">{t('empty')}</p>
          <Link href="/search" className={LINK}>
            {t('find')}
          </Link>
        </div>
      ) : (
        <div
          role="region"
          aria-label={t('row')}
          tabIndex={0}
          className={cn('-mx-1 overflow-x-auto px-1 pb-2', focusRing)}
        >
          <ul className="flex gap-4">
            {want.items.map((book) => (
              <li key={book.userBookId} className="w-28 shrink-0">
                <Link
                  href={workHref(book.workRef)}
                  className={cn('block rounded-(--radius-card)', focusRing)}
                >
                  <BookCover
                    size="md"
                    title={book.title}
                    author={book.authors[0]}
                    coverUrl={book.coverUrl}
                    coverAlt={coverAlt(book)}
                    tone={pickCoverTone(book.title)}
                    className="w-full"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
