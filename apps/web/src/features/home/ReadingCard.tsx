'use client';

import { type HomeReadingItem, pickCoverTone } from '@verso/shared';
import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import { useRef } from 'react';
import { focusRing } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import { BookCover, ProgressBar } from '@/components/verso';
import { bookHref } from '@/features/book-detail/book-detail-layout';
import { useCoverAlt } from '@/features/library/LibraryCard';
import { useLibraryFormat } from '@/features/library/library-format';
import { useOpenLogProgress } from '@/features/progress/LogProgressHost';
import { useAuthorLine } from '@/lib/use-author-line';
import { cn } from '@/lib/utils';

/** One book of the Currently reading carousel: cover on the left, progress on the right. */
export function ReadingCard({ book }: { book: HomeReadingItem }) {
  const authorLine = useAuthorLine();
  const t = useTranslations();
  const format = useLibraryFormat();
  const intl = useFormatter();
  const coverAlt = useCoverAlt();
  const openLog = useOpenLogProgress();
  const logButton = useRef<HTMLButtonElement>(null);
  const { progress } = book;

  // Pages show their percent on the right; a percent shows the pages left, when they are known.
  const percent = progress ? intl.number(progress.percentBp / 10000, { style: 'percent' }) : '';
  const pagesLeft =
    progress && progress.currentPage !== null && progress.pageCount !== null
      ? Math.max(0, progress.pageCount - progress.currentPage)
      : null;
  const side =
    progress?.unit === 'PAGES'
      ? percent
      : pagesLeft === null
        ? ''
        : t('home.reading.pagesLeft', { count: pagesLeft });

  return (
    <li className="flex w-[300px] shrink-0 snap-start gap-5 rounded-(--radius-card) border border-border bg-surface p-5 md:w-[372px]">
      <Link
        href={bookHref(book.userBookId)}
        className={cn(
          'block w-24 shrink-0 self-start rounded-(--radius-cover-open) md:w-30',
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
      <div className="flex min-w-0 flex-1 flex-col">
        <Link
          href={bookHref(book.userBookId)}
          className={cn(
            'rounded-(--radius-chip) font-serif text-2xl leading-[1.1] font-medium break-words text-foreground hover:text-accent-text pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center',
            focusRing,
          )}
        >
          {book.title}
        </Link>
        <p className="mt-1 text-sm break-words text-muted">{authorLine(book.authors)}</p>
        {book.isReread ? (
          <p className="mt-2 text-xs text-muted">
            {t('home.reading.reread', { count: book.readCount })}
          </p>
        ) : null}
        <div className="min-h-4 flex-1" />
        <ProgressBar
          valueBp={progress?.percentBp ?? 0}
          label={t('home.reading.progressLabel', { title: book.title })}
        />
        <div className="mt-2 flex justify-between gap-2 text-[13px] text-muted tabular-nums">
          <span>{progress ? format.progress(progress) : null}</span>
          <span>{side}</span>
        </div>
        <Button
          ref={logButton}
          variant="secondary"
          className="mt-3.5 bg-background"
          aria-label={t('logProgress.actionFor', { title: book.title })}
          onClick={() => openLog(book, logButton)}
        >
          {t('logProgress.action')}
        </Button>
      </div>
    </li>
  );
}
