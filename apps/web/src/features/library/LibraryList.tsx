'use client';

import type { LibraryItem, LibrarySort } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { LibraryRow } from './LibraryRow';

export function LibraryList({ books, sort }: { books: LibraryItem[]; sort: LibrarySort }) {
  const t = useTranslations('libraryPage');

  return (
    <ul aria-label={t('booksLabel')} className="divide-y divide-border">
      {books.map((book) => (
        <li key={book.userBookId} data-book={book.userBookId}>
          <LibraryRow book={book} sort={sort} />
        </li>
      ))}
    </ul>
  );
}
