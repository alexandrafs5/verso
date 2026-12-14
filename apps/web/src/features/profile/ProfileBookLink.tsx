'use client';

import { type ProfileBook, pickCoverTone } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { BookCover, type BookCoverSize } from '@/components/verso/BookCover';
import { workHref } from '@/features/catalog/hrefs';
import { useAuthorLine } from '@/lib/use-author-line';
import { cn } from '@/lib/utils';

/** The cover of a book on a profile, a link to its work page. */
export function ProfileBookCover({
  book,
  size = 'md',
  className,
}: {
  book: ProfileBook;
  size?: BookCoverSize;
  className?: string;
}) {
  const t = useTranslations('profile');
  const authorLine = useAuthorLine();
  const alt =
    book.authors.length > 0
      ? t('coverAltBy', { title: book.title, authors: authorLine(book.authors) })
      : t('coverAlt', { title: book.title });

  return (
    <Link
      href={workHref(book.workRef)}
      className={cn('block shrink-0 rounded-(--radius-card)', focusRing, className)}
    >
      <BookCover
        size={size}
        title={book.title}
        author={book.authors[0]}
        coverUrl={book.coverUrl}
        coverAlt={alt}
        tone={pickCoverTone(book.title)}
        className="w-full"
      />
    </Link>
  );
}
