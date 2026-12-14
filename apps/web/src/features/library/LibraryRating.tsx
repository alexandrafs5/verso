'use client';

import { useTranslations } from 'next-intl';
import { RatingDisplay } from '@/components/verso';
import { useLibraryFormat } from './library-format';

/** The rating of a library book, named for screen readers. An unrated book shows nothing. */
export function LibraryRating({ value, className }: { value: number | null; className?: string }) {
  const t = useTranslations();
  const format = useLibraryFormat();
  if (value === null || !format.ratingStyle) return null;

  return (
    <span className="block">
      <span className="sr-only">{t('libraryPage.rating')} </span>
      <RatingDisplay
        value={value}
        style={format.ratingStyle}
        formatted={format.rating(value, format.ratingStyle)}
        emptyLabel={t('rating.empty')}
        className={className}
      />
    </span>
  );
}
