'use client';

import { type HomeReadingItem, pickCoverTone } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { focusRing } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import { BookCover, ProgressBar } from '@/components/verso';
import { bookHref } from '@/features/book-detail/book-detail-layout';
import { useCoverAlt } from '@/features/library/LibraryCard';
import { useLibraryFormat } from '@/features/library/library-format';
import { useOpenLogProgress } from '@/features/progress/LogProgressHost';
import { cn } from '@/lib/utils';

/** One book of the Currently reading carousel. */
export function ReadingCard({ book }: { book: HomeReadingItem }) {
  const t = useTranslations();
  const format = useLibraryFormat();
  const coverAlt = useCoverAlt();
  const openLog = useOpenLogProgress();
  const logButton = useRef<HTMLButtonElement>(null);

  return (
    <li className="flex w-44 shrink-0 snap-start flex-col gap-2 md:w-48">
      <Link
        href={bookHref(book.userBookId)}
        className={cn('flex flex-col gap-2 rounded-(--radius-card)', focusRing)}
      >
        <BookCover
          size="lg"
          title={book.title}
          author={book.authors[0]}
          coverUrl={book.coverUrl}
          coverAlt={coverAlt(book)}
          tone={pickCoverTone(book.title)}
          className="w-full"
        />
        <span className="block font-serif text-lg leading-snug break-words text-foreground">
          {book.title}
        </span>
        <span className="block text-sm break-words text-muted">{book.authors.join(', ')}</span>
      </Link>
      <ProgressBar
        valueBp={book.progress?.percentBp ?? 0}
        label={t('home.reading.progressLabel', { title: book.title })}
      />
      <p className="text-sm tabular-nums text-muted">
        {book.progress ? format.progress(book.progress) : null}
      </p>
      {book.isReread ? (
        <p className="text-sm text-muted">{t('home.reading.reread', { count: book.readCount })}</p>
      ) : null}
      <Button
        ref={logButton}
        variant="secondary"
        size="sm"
        aria-label={t('logProgress.actionFor', { title: book.title })}
        onClick={() => openLog(book, logButton)}
      >
        {t('logProgress.action')}
      </Button>
    </li>
  );
}
