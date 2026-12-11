'use client';

import { GENRES, type StatsResponse } from '@verso/shared';
import { useLocale, useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { cn } from '@/lib/utils';
import type { BooksSubject } from './BooksDialog';
import { PANEL, PANEL_TITLE } from './stats-layout';

type GenresPanelProps = {
  genres: StatsResponse['genres'];
  onOpen: (subject: BooksSubject, opener: HTMLElement) => void;
};

/**
 * The top genres of the finished reads, as bars that open their books. Plain HTML, so each row is a
 * button. A genre outside the fixed list keeps its stored name.
 */
export function GenresPanel({ genres, onOpen }: GenresPanelProps) {
  const t = useTranslations('stats');
  const tGenre = useTranslations('genres');
  const number = new Intl.NumberFormat(useLocale());
  const most = Math.max(...genres.map((genre) => genre.books));

  return (
    <section aria-labelledby="stats-genres" className={PANEL}>
      <h2 id="stats-genres" className={PANEL_TITLE}>
        {t('charts.genres')}
      </h2>
      <ul className="mt-3">
        {genres.map(({ slug, name, books }) => {
          const known = GENRES.find((genre) => genre.slug === slug);
          const label = known ? tGenre(known.slug) : name;
          return (
            <li key={slug}>
              <button
                type="button"
                onClick={(event) =>
                  onOpen({ kind: 'genre', id: slug, name: label }, event.currentTarget)
                }
                className={cn(
                  'grid min-h-11 w-full cursor-pointer grid-cols-[112px_minmax(0,1fr)_auto] items-center gap-3 rounded-(--radius-chip) text-left text-[13px] hover:bg-border/40',
                  focusRing,
                )}
              >
                <span className="truncate text-muted">{label}</span>
                <span aria-hidden="true" className="block h-2">
                  <span
                    className="block h-full bg-tobacco"
                    style={{ width: `${(books / most) * 100}%` }}
                  />
                </span>
                <span className="min-w-6 text-right tabular-nums">
                  {number.format(books)}
                  <span className="sr-only"> {t('books.unit', { count: books })}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
