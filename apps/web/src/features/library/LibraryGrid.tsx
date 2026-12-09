'use client';

import type { LibraryItem } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { GRID_COLUMNS } from './library-layout';
import { LibraryCard } from './LibraryCard';

export function LibraryGrid({ books }: { books: LibraryItem[] }) {
  const t = useTranslations('libraryPage');

  return (
    <ul aria-label={t('booksLabel')} className={GRID_COLUMNS}>
      {books.map((book) => (
        <li key={book.userBookId} className="min-w-0">
          <LibraryCard book={book} />
        </li>
      ))}
    </ul>
  );
}
