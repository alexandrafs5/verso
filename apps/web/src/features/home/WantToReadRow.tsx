'use client';

import { type HomeResponse, pickCoverTone } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { BookCover } from '@/components/verso';
import { workHref } from '@/features/catalog/hrefs';
import { useCoverAlt } from '@/features/library/LibraryCard';
import { cn } from '@/lib/utils';
import { SectionLabel } from './SectionLabel';

const LINK = cn(
  'text-sm text-accent-text underline-offset-4 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center',
  focusRing,
);

/** A grid of covers to pick the next book from. */
export function WantToReadRow({ want }: { want: HomeResponse['wantToRead'] }) {
  const t = useTranslations('home.want');
  const coverAlt = useCoverAlt();

  return (
    <section aria-labelledby="home-want">
      <div className="mb-5 flex items-baseline justify-between gap-4">
        <SectionLabel id="home-want">{t('heading')}</SectionLabel>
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
        <ul aria-label={t('row')} className="grid grid-cols-3 gap-3.5 md:grid-cols-6 md:gap-7">
          {want.items.map((book) => (
            <li key={book.userBookId}>
              <Link
                href={workHref(book.workRef)}
                className={cn(
                  'block rounded-(--radius-card) transition-transform duration-200 hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0',
                  focusRing,
                )}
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
      )}
    </section>
  );
}
