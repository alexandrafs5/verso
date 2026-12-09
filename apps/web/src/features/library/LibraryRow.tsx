'use client';

import { type LibraryItem, type LibrarySort, pickCoverTone } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { LockIcon } from '@/components/ui/icons';
import { BookCover, RatingDisplay, TagChip } from '@/components/verso';
import { workHref } from '@/features/catalog/hrefs';
import { cn } from '@/lib/utils';
import { useLibraryFormat } from './library-format';
import { ROW_COLUMNS } from './library-layout';
import { useCoverAlt } from './LibraryCard';

// An empty cell keeps its column on desktop and takes no space below it.
const CELL = 'min-w-0 empty:hidden min-[1200px]:empty:block';

/** One book of the list view. The date follows the sort (SPEC 22). */
export function LibraryRow({ book, sort }: { book: LibraryItem; sort: LibrarySort }) {
  const t = useTranslations();
  const format = useLibraryFormat();
  const coverAlt = useCoverAlt();

  return (
    <Link
      href={workHref(book.workRef)}
      className={cn(
        'flex items-start gap-4 rounded-(--radius-card) px-2 py-3 hover:bg-surface min-[1200px]:items-center',
        focusRing,
      )}
    >
      <BookCover
        size="sm"
        title={book.title}
        coverUrl={book.coverUrl}
        coverAlt={coverAlt(book)}
        tone={pickCoverTone(book.title)}
        className="w-12 md:w-16"
      />
      <span className={cn('block min-w-0 flex-1', ROW_COLUMNS)}>
        <span className="block min-w-0">
          <span className="block font-serif text-lg leading-snug break-words text-foreground">
            {book.title}
          </span>
          <span className="block text-sm break-words text-muted">{book.authors.join(', ')}</span>
          {book.hiddenFromProfile ? (
            <span className="mt-1 inline-flex text-muted">
              <LockIcon aria-hidden="true" />
              <span className="sr-only">{t('libraryPage.hidden')}</span>
            </span>
          ) : null}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted min-[1200px]:contents">
          <span className={CELL}>{t(`status.${book.status}`)}</span>
          <span className={cn(CELL, 'tabular-nums')}>
            {book.progress ? format.progress(book.progress) : null}
          </span>
          <span className={cn(CELL, 'max-md:hidden')}>
            {book.rating !== null && format.ratingStyle ? (
              <RatingDisplay
                value={book.rating}
                style={format.ratingStyle}
                formatted={format.rating(book.rating, format.ratingStyle)}
                emptyLabel={t('rating.empty')}
              />
            ) : null}
          </span>
          <span className={cn(CELL, 'flex flex-wrap gap-1 max-md:hidden')}>
            {book.tags.map((tag) => (
              <TagChip key={tag.id} name={tag.name} color={tag.color} />
            ))}
          </span>
          <span className={cn(CELL, 'max-md:hidden')}>
            {sort === 'finished' ? (
              <>
                {t('libraryPage.finished')}{' '}
                {book.finishedOn ? (
                  format.calendarDay(book.finishedOn)
                ) : (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">{t('libraryPage.dateUnknown')}</span>
                  </>
                )}
              </>
            ) : (
              `${t('libraryPage.added')} ${format.addedDay(book)}`
            )}
          </span>
        </span>
      </span>
    </Link>
  );
}
