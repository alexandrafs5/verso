'use client';

import { type LibraryItem, type LibraryProgress, Rating, type RatingStyle } from '@verso/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useMe } from '@/features/me/use-me';

/** A rating in the user's style, with the decimal separator of the locale. */
export function formatRating(value: number, style: RatingStyle, locale: string): string {
  const text = Rating.of(value).format(style);
  const decimals = text.split('.')[1]?.length ?? 0;
  return new Intl.NumberFormat(locale, { minimumFractionDigits: decimals }).format(Number(text));
}

/** The texts of a library book that follow the locale and the user's settings. */
export function useLibraryFormat() {
  const t = useTranslations('libraryPage');
  const locale = useLocale();
  const settings = useMe().data?.settings;

  const day = (date: Date, timeZone: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone }).format(date);

  return {
    /** Unknown until the settings load. */
    ratingStyle: settings?.ratingStyle,
    rating: (value: number, style: RatingStyle) => formatRating(value, style, locale),
    progress: ({ unit, percentBp, currentPage, pageCount }: LibraryProgress): string =>
      unit === 'PAGES' && currentPage !== null && pageCount !== null
        ? t('progressPages', { page: currentPage, total: pageCount })
        : new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(
            percentBp / 10000,
          ),
    /** The day the book was added, in the user's time zone. */
    addedDay: ({ addedAt }: LibraryItem) => day(new Date(addedAt), settings?.timeZone ?? 'UTC'),
    /** The day of a moment, in the user's time zone. */
    day: (moment: string) => day(new Date(moment), settings?.timeZone ?? 'UTC'),
    /** A date without a time must not move with the time zone. */
    calendarDay: (date: string) => day(new Date(`${date}T00:00:00Z`), 'UTC'),
  };
}
