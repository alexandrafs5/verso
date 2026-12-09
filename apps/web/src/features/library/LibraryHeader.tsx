'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import { PlusIcon } from '@/components/ui/icons';

type LibraryHeaderProps = {
  /** Every book of the library; unknown while the first load fails. */
  total: number | undefined;
};

export function LibraryHeader({ total }: LibraryHeaderProps) {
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
