'use client';

import type { StatsResponse } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { authorHref } from '@/features/catalog/hrefs';
import { cn } from '@/lib/utils';
import { PANEL, PANEL_TITLE } from './stats-layout';

/** Ranked authors with up to three of the covers read. */
export function AuthorsPanel({ authors }: { authors: StatsResponse['authors'] }) {
  const t = useTranslations('stats.authors');
  return (
    <section aria-labelledby="stats-authors" className={PANEL}>
      <h2 id="stats-authors" className={PANEL_TITLE}>
        {t('heading')}
      </h2>
      <ol className="mt-3">
        {authors.map((author, index) => (
          <li
            key={author.ref}
            className="flex items-center gap-3 border-b border-border py-2 last:border-b-0"
          >
            <span aria-hidden="true" className="w-4 text-[13px] text-muted tabular-nums">
              {index + 1}
            </span>
            <span className="flex shrink-0 gap-1">
              {author.coverUrls.map((url) => (
                <img
                  key={url}
                  src={url}
                  alt={t('cover', { author: author.name })}
                  loading="lazy"
                  className="aspect-[2/3] w-7 rounded-l-(--radius-cover-spine) rounded-r-(--radius-cover-open) bg-border object-cover"
                />
              ))}
            </span>
            <Link
              href={authorHref(author.ref)}
              className={cn(
                'flex min-h-11 min-w-0 flex-1 items-center text-sm wrap-anywhere underline-offset-4 hover:text-accent-text hover:underline',
                focusRing,
              )}
            >
              {author.name}
            </Link>
            <span className="shrink-0 text-[13px] text-muted">
              {t('books', { count: author.books })}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
