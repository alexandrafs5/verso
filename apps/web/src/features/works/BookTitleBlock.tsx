'use client';

import type { WorkDetail } from '@verso/shared';
import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { authorHref, seriesHref } from '@/features/catalog/hrefs';
import { AUTHORS_SHOWN } from '@/lib/use-author-line';
import { cn } from '@/lib/utils';
import { GenreChips } from './GenreChips';

type BookTitleBlockProps = {
  title: string;
  subtitle?: string | null;
  authors: { ref: string; name: string }[];
  /** The catalog data of the work. Absent while it loads: the block shows what it has. */
  work?: Pick<WorkDetail, 'series' | 'firstPublishYear' | 'genres'> | null;
};

/** Title, authors, series, year and genres: the head of S3 and S8 (design prototype). */
export function BookTitleBlock({ title, subtitle, authors, work }: BookTitleBlockProps) {
  const t = useTranslations('work');
  const format = useFormatter();
  const series = work?.series ?? null;
  const year = work?.firstPublishYear ?? null;
  const hasGenres = (work?.genres.length ?? 0) > 0;

  return (
    <div className="text-center md:text-left">
      <h1 className="font-serif text-4xl leading-[1.05] font-medium tracking-[-0.01em] text-balance break-words md:text-[56px] md:leading-[1.05]">
        {title}
      </h1>
      {subtitle ? (
        <p className="mt-1 font-serif text-xl break-words text-muted">{subtitle}</p>
      ) : null}
      {authors.length > 0 || series ? (
        <div className="mt-2 flex flex-wrap items-baseline justify-center gap-x-3.5 gap-y-1.5 md:justify-start">
          {authors.length > 0 ? (
            <p className="text-[17px] break-words">
              {authors.slice(0, AUTHORS_SHOWN).map((author, index) => (
                <span key={author.ref}>
                  {index > 0 ? ', ' : null}
                  <Link
                    href={authorHref(author.ref)}
                    className={cn(
                      'rounded-sm text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground',
                      focusRing,
                    )}
                  >
                    {author.name}
                  </Link>
                </span>
              ))}
              {authors.length > AUTHORS_SHOWN ? (
                <span className="text-muted">
                  {' '}
                  {t('moreAuthors', { count: authors.length - AUTHORS_SHOWN })}
                </span>
              ) : null}
            </p>
          ) : null}
          {series ? (
            <Link
              href={seriesHref(series.id)}
              className={cn(
                'rounded-sm text-sm font-medium text-accent-text underline-offset-4 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center',
                focusRing,
              )}
            >
              {series.position === null
                ? t('seriesPart', { name: series.name })
                : t('seriesBook', { position: format.number(series.position), name: series.name })}
            </Link>
          ) : null}
        </div>
      ) : null}
      {year !== null || hasGenres ? (
        <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 md:justify-start">
          {year === null ? null : (
            <span className="text-[13px] text-muted">{t('firstPublished', { year })}</span>
          )}
          <GenreChips genres={work?.genres ?? []} />
        </div>
      ) : null}
    </div>
  );
}
