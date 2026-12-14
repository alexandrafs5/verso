'use client';

import { type LibraryItem, type LibraryTag, pickCoverTone } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { LockIcon } from '@/components/ui/icons';
import { BookCover, ProgressBar } from '@/components/verso';
import { bookHref } from '@/features/book-detail/book-detail-layout';
import { useAuthorLine } from '@/lib/use-author-line';
import { cn } from '@/lib/utils';
import { CardMenu } from './CardMenu';
import { LibraryRating } from './LibraryRating';

/** The alt text of a cover, which also names the link around it. */
export function useCoverAlt() {
  const authorLine = useAuthorLine();
  const t = useTranslations('libraryPage');
  return (book: Pick<LibraryItem, 'title' | 'authors'>) =>
    book.authors.length > 0
      ? t('coverAltBy', { title: book.title, authors: authorLine(book.authors) })
      : t('coverAlt', { title: book.title });
}

// Dark chips with light text, legible on any cover (design prototype).
const MARK =
  'absolute z-10 rounded-(--radius-chip) bg-[rgb(30_26_23/0.78)] text-[11px] font-medium text-[var(--cover-ink)]';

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
  const authorLine = useAuthorLine();
  const t = useTranslations();
  const coverAlt = useCoverAlt();

  return (
    <div className="group">
      <div className="relative">
        <Link
          href={bookHref(book.userBookId)}
          className={cn('@container relative block rounded-(--radius-card)', focusRing)}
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
              'pointer-events-none absolute inset-0 hidden flex-col justify-end gap-1 overflow-hidden bg-[rgb(30_26_23/0.86)] p-[12%] text-[var(--cover-ink)] opacity-0',
              'rounded-l-(--radius-cover-spine) rounded-r-(--radius-cover-open)',
              'transition-opacity duration-(--duration-fast) motion-reduce:transition-none',
              '[@media(hover:hover)]:flex group-hover:opacity-100 group-focus-within:opacity-100 group-has-data-[state=open]:opacity-100',
            )}
          >
            {/* The cover already names the title and the author. */}
            <span
              aria-hidden="true"
              className="line-clamp-4 font-serif text-[length:max(16px,12cqw)] leading-[1.1]"
            >
              {book.title}
            </span>
            <span aria-hidden="true" className="line-clamp-2 mt-1 text-xs opacity-80">
              {authorLine(book.authors)}
            </span>
            <span className="[&_.text-muted]:text-(--cover-ink)/70">
              <LibraryRating value={book.rating} className="flex-wrap" />
            </span>
          </span>
          {book.hiddenFromProfile ? (
            <span
              className={cn(MARK, 'top-1.5 left-2 flex size-[22px] items-center justify-center')}
            >
              <LockIcon aria-hidden="true" />
              <span className="sr-only">{t('libraryPage.hidden')}</span>
            </span>
          ) : null}
          {book.readCount >= 2 ? (
            <span className={cn(MARK, 'top-1.5 right-1.5 px-1.5 py-0.5')}>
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
          className="absolute top-1.5 right-1.5 z-20 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 data-[state=open]:opacity-100"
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
