'use client';

import { type LibraryItem, type LibrarySort, pickCoverTone } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { focusRing } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import { LockIcon } from '@/components/ui/icons';
import { BookCover, TagDot } from '@/components/verso';
import { bookHref } from '@/features/book-detail/book-detail-layout';
import { useOpenLogProgress } from '@/features/progress/LogProgressHost';
import { useAuthorLine } from '@/lib/use-author-line';
import { cn } from '@/lib/utils';
import { useLibraryFormat } from './library-format';
import { ROW_COLUMNS } from './library-layout';
import { useCoverAlt } from './LibraryCard';
import { LibraryRating } from './LibraryRating';

// An empty cell keeps its column on desktop and takes no space below it.
const CELL = 'min-w-0 empty:hidden desktop:empty:block';

const STATUS_DOT: Record<LibraryItem['status'], string> = {
  READING: 'bg-accent',
  READ: 'bg-success',
  WANT_TO_READ: 'bg-tobacco',
  ABANDONED: 'bg-muted',
};

/** One book of the list view, laid out like the design prototype. The date follows the sort. */
export function LibraryRow({ book, sort }: { book: LibraryItem; sort: LibrarySort }) {
  const authorLine = useAuthorLine();
  const t = useTranslations();
  const format = useLibraryFormat();
  const coverAlt = useCoverAlt();
  const openLog = useOpenLogProgress();
  const logButton = useRef<HTMLButtonElement>(null);

  return (
    <div className="flex items-start gap-2 desktop:items-center">
      <Link
        href={bookHref(book.userBookId)}
        className={cn(
          'flex min-w-0 flex-1 items-start gap-5 px-2 py-3.5 text-foreground hover:bg-surface desktop:items-center',
          focusRing,
        )}
      >
        <BookCover
          size="sm"
          title={book.title}
          coverUrl={book.coverUrl}
          coverAlt={coverAlt(book)}
          tone={pickCoverTone(book.title)}
          className="w-11"
        />
        <span className={cn('block min-w-0 flex-1', ROW_COLUMNS)}>
          <span className="block min-w-0">
            <span className="block font-serif text-[21px] leading-[1.15] font-medium break-words">
              {book.title}
            </span>
            <span className="mt-0.5 block text-[13px] break-words text-muted">
              {authorLine(book.authors)}
            </span>
            {book.hiddenFromProfile ? (
              <span className="mt-1 inline-flex text-muted">
                <LockIcon aria-hidden="true" />
                <span className="sr-only">{t('libraryPage.hidden')}</span>
              </span>
            ) : null}
          </span>
          <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted desktop:contents desktop:text-[13px]">
            <span className={cn(CELL, 'flex items-center gap-2')}>
              <span
                aria-hidden="true"
                className={cn('size-[7px] shrink-0 rounded-full', STATUS_DOT[book.status])}
              />
              <span className="desktop:text-foreground">{t(`status.${book.status}`)}</span>
            </span>
            <span className={cn(CELL, 'tabular-nums')}>
              {book.progress ? format.progress(book.progress) : null}
            </span>
            <span className={cn(CELL, 'max-md:hidden')}>
              {book.rating === null ? null : <LibraryRating value={book.rating} />}
            </span>
            <span className={cn(CELL, 'flex flex-wrap gap-x-1.5 gap-y-1 max-md:hidden')}>
              {book.tags.map((tag) => (
                <span key={tag.id} className="flex items-center gap-[5px] text-xs">
                  <TagDot color={tag.color} />
                  {tag.name}
                </span>
              ))}
            </span>
            <span className={cn(CELL, 'text-right max-md:hidden')}>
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
      {book.status === 'READING' && book.progress ? (
        <Button
          ref={logButton}
          variant="secondary"
          size="sm"
          className="mt-3 shrink-0 desktop:mt-0"
          aria-label={t('logProgress.actionFor', { title: book.title })}
          onClick={() => openLog(book, logButton)}
        >
          {t('logProgress.action')}
        </Button>
      ) : null}
    </div>
  );
}
