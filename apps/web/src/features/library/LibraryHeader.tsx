'use client';

import { LIBRARY_SORTS, type LibrarySort } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import { PlusIcon } from '@/components/ui/icons';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ViewToggle } from './ViewToggle';

type LibraryHeaderProps = {
  /** Every book of the library; unknown while the first load fails. */
  total: number | undefined;
  sort: LibrarySort;
  onSortChange: (sort: LibrarySort) => void;
};

export function LibraryHeader({ total, sort, onSortChange }: LibraryHeaderProps) {
  const t = useTranslations();

  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h1>{t('libraryPage.title')}</h1>
        {total === undefined ? null : (
          <p className="text-muted tabular-nums">{t('plurals.books', { count: total })}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ViewToggle />
        <Select value={sort} onValueChange={(next) => onSortChange(next as LibrarySort)}>
          <SelectTrigger aria-label={t('libraryPage.sortLabel')} className="w-auto min-w-[7.5rem]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LIBRARY_SORTS.map((value) => (
              <SelectItem key={value} value={value}>
                {t(`libraryPage.sort.${value}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button asChild variant="secondary" className={focusRing}>
          <Link href="/books/new">{t('libraryPage.addManually')}</Link>
        </Button>
        <Button asChild className={focusRing}>
          <Link href="/search">
            <PlusIcon aria-hidden="true" />
            {t('libraryPage.addBook')}
          </Link>
        </Button>
      </div>
    </header>
  );
}
