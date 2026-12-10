'use client';

import { type LibraryItem, type LibraryTag, pickCoverTone } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { LockIcon } from '@/components/ui/icons';
import { BookCover, ProgressBar } from '@/components/verso';
import { bookHref } from '@/features/book-detail/book-detail-layout';
import { cn } from '@/lib/utils';
import { CardMenu } from './CardMenu';
import { LibraryRating } from './LibraryRating';

/** The alt text of a cover, which also names the link around it. */
export function useCoverAlt() {
  const t = useTranslations('libraryPage');
  return (book: Pick<LibraryItem, 'title' | 'authors'>) =>
    book.authors.length > 0
      ? t('coverAltBy', { title: book.title, authors: book.authors.join(', ') })
      : t('coverAlt', { title: book.title });
}

// Opaque, so the marks stay legible on light and dark covers.
const MARK =
  'absolute z-10 rounded-(--radius-chip) border border-border bg-raised px-1.5 py-0.5 text-xs font-medium text-foreground';

type LibraryCardProps = {
  book: LibraryItem;
  /** Every tag of the user, for the quick menu. */
  tags: LibraryTag[];
  onChangeStart: (userBookId: string) => void;
};

/**
 * One book of the grid: the cover only (DESIGN S7). With a pointer that hovers, hover or keyboard
 * focus shows the overlay and the "more" button. Without one, the button is always there.
 */
export function LibraryCard({ book, tags, onChangeStart }: LibraryCardProps) {
  const t = useTranslations();
  const coverAlt = useCoverAlt();

  return (
    <div className="group">
      <div className="relative">
        <Link
          href={bookHref(book.userBookId)}
          className={cn('relative block rounded-(--radius-card)', focusRing)}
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
          <span
            className={cn(
              'pointer-events-none absolute inset-0 hidden flex-col justify-end gap-1 overflow-hidden bg-raised/95 p-3 pb-9 text-foreground opacity-0',
              'rounded-l-(--radius-cover-spine) rounded-r-(--radius-cover-open)',
              'transition-opacity duration-(--duration-fast) motion-reduce:transition-none',
              '[@media(hover:hover)]:flex group-hover:opacity-100 group-focus-within:opacity-100 group-has-data-[state=open]:opacity-100',
            )}
          >
            {/* The cover already names the title and the author. */}
            <span aria-hidden="true" className="line-clamp-4 font-serif text-lg leading-tight">
              {book.title}
            </span>
            <span aria-hidden="true" className="line-clamp-2 text-xs text-muted">
              {book.authors.join(', ')}
            </span>
            <LibraryRating value={book.rating} className="flex-wrap" />
          </span>
          {book.hiddenFromProfile ? (
            <span className={cn(MARK, 'top-1 left-1')}>
              <LockIcon aria-hidden="true" />
              <span className="sr-only">{t('libraryPage.hidden')}</span>
            </span>
          ) : null}
          {book.readCount >= 2 ? (
            <span className={cn(MARK, 'right-1 bottom-1')}>
              <span aria-hidden="true">
                {t('library.readCountShort', { count: book.readCount })}
              </span>
              <span className="sr-only">{t('library.readCount', { count: book.readCount })}</span>
            </span>
          ) : null}
        </Link>
        {/* Beside the link, never inside it. */}
        <CardMenu
          book={book}
          tags={tags}
          onChangeStart={onChangeStart}
          className="absolute top-1 right-1 z-20 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 data-[state=open]:opacity-100"
        />
      </div>
      {book.progress ? (
        <ProgressBar
          valueBp={book.progress.percentBp}
          label={t('libraryPage.progressLabel', { title: book.title })}
          className="mt-2"
        />
      ) : null}
    </div>
  );
}
