'use client';

import type { WorkSummary } from '@verso/shared';
import { pickCoverTone } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { BookCover } from '@/components/verso';
import { focusRing } from '@/components/shell/nav';
import { LibraryControl } from '@/features/library/LibraryControl';
import { useAuthorLine } from '@/lib/use-author-line';
import { cn } from '@/lib/utils';

export function workHref(ref: string): string {
  return `/works/${encodeURIComponent(ref)}`;
}

export function SearchResultRow({ work }: { work: WorkSummary }) {
  const authorLine = useAuthorLine();
  const t = useTranslations('search.page');
  const authors = authorLine(work.authors.map((a) => a.name));
  const meta = [
    authors || null,
    work.firstPublishYear === null ? null : String(work.firstPublishYear),
    work.editionCount === null ? null : t('editions', { count: work.editionCount }),
  ].filter((part): part is string => part !== null);

  return (
    <li>
      {/* The highlight covers the whole row, control included. */}
      <div className="md:flex md:items-center md:gap-4">
        <Link
          href={workHref(work.ref)}
          className={cn(
            'flex items-center gap-4 rounded-(--radius-card) py-4 md:pointer-fine:min-w-0 md:flex-1',
            focusRing,
          )}
        >
          <BookCover
            size="sm"
            title={work.title}
            author={authors || undefined}
            coverUrl={work.coverUrl}
            coverAlt={t('coverAlt', { title: work.title })}
            tone={pickCoverTone(work.title)}
            className="w-12"
          />
          <div className="min-w-0 flex-1">
            <p className="font-serif text-[22px] leading-[1.15] font-medium break-words text-foreground">
              {work.title}
            </p>
            {meta.length > 0 ? (
              <p className="mt-[3px] text-[13px] break-words text-muted">{meta.join(' · ')}</p>
            ) : null}
          </div>
        </Link>
        {/* Beside the link, never inside it. On phones under the text (past the cover), or
            further left on narrow ones so it fits. */}
        <div className="pb-4 pl-16 md:shrink-0 md:pb-0 md:pl-0">
          <LibraryControl
            workRef={work.ref}
            title={work.title}
            libraryStatus={work.libraryStatus}
            compact
          />
        </div>
      </div>
    </li>
  );
}
