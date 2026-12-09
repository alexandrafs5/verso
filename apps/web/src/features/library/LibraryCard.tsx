'use client';

import { type LibraryItem, pickCoverTone } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { BookCover } from '@/components/verso';
import { workHref } from '@/features/catalog/hrefs';
import { cn } from '@/lib/utils';

/** The alt text of a cover, which also names the link around it. */
export function useCoverAlt() {
  const t = useTranslations('libraryPage');
  return (book: LibraryItem) =>
    book.authors.length > 0
      ? t('coverAltBy', { title: book.title, authors: book.authors.join(', ') })
      : t('coverAlt', { title: book.title });
}

/** One book of the grid: the cover only (DESIGN S7). */
export function LibraryCard({ book }: { book: LibraryItem }) {
  const coverAlt = useCoverAlt();

  return (
    <Link
      href={workHref(book.workRef)}
      className={cn('block rounded-(--radius-card) hover:opacity-90', focusRing)}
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
  );
}
