'use client';

import type { StatsResponse } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { cn } from '@/lib/utils';
import type { BooksSubject } from './BooksDialog';
import { PANEL, PANEL_TITLE } from './stats-layout';

/** Ranked authors with up to three of the covers read. */
export function AuthorsPanel({
  authors,
  onOpen,
}: {
  authors: StatsResponse['authors'];
  onOpen: (subject: BooksSubject, opener: HTMLElement) => void;
}) {
  const t = useTranslations('stats.authors');
  return (
    <section aria-labelledby="stats-authors" className={PANEL}>
      <h2 id="stats-authors" className={PANEL_TITLE}>
        {t('heading')}
      </h2>
      <ol className="mt-3">
        {authors.map((author, index) => (
          <li key={author.ref} className="border-b border-border last:border-b-0">
            <button
              type="button"
              onClick={(event) =>
                onOpen({ kind: 'author', id: author.ref, name: author.name }, event.currentTarget)
              }
              className={cn(
                'flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-(--radius-chip) py-2 text-left hover:bg-border/40',
                focusRing,
              )}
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
              <span className="min-w-0 flex-1 text-sm wrap-anywhere">{author.name}</span>
              <span className="shrink-0 text-[13px] text-muted">
                {t('books', { count: author.books })}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
