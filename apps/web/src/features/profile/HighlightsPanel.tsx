'use client';

import type { ProfileHighlight } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/shell/nav';
import { EmptyState, ErrorState } from '@/components/verso';
import { CollapsibleText } from '@/features/annotations/CollapsibleText';
import { usePositionLabel } from '@/features/annotations/use-position-label';
import { workHref } from '@/features/catalog/hrefs';
import { useLibraryFormat } from '@/features/library/library-format';
import { cn } from '@/lib/utils';
import { ProfileBookCover } from './ProfileBookLink';
import { ProfileLoadMore } from './ProfileLoadMore';
import { RowsSkeleton } from './ProfileSkeleton';
import { useProfileHighlights } from './use-profile';

/** The Highlights tab: public highlights with their public notes, newest first. */
export function HighlightsPanel({ username }: { username: string }) {
  const t = useTranslations('profile');
  const tCommon = useTranslations('common');
  const highlights = useProfileHighlights(username, true);
  const items = highlights.data?.pages.flatMap((page) => page.items) ?? [];

  if (highlights.isPending) return <RowsSkeleton />;
  if (!highlights.data) {
    return (
      <ErrorState
        heading={t('tabErrorHeading')}
        description={t('tabErrorBody')}
        retryLabel={tCommon('retry')}
        onRetry={() => void highlights.refetch()}
      />
    );
  }
  if (items.length === 0) {
    return (
      <EmptyState
        heading={t('emptyHighlightsHeading')}
        description={t('emptyHighlightsBody')}
        headingLevel="h3"
      />
    );
  }

  return (
    <>
      <ul className="divide-y divide-border">
        {items.map((highlight) => (
          <li key={highlight.id} className="py-5 first:pt-0">
            <HighlightRow highlight={highlight} />
          </li>
        ))}
      </ul>
      <ProfileLoadMore
        hasMore={highlights.hasNextPage}
        loading={highlights.isFetchingNextPage}
        failed={highlights.isFetchNextPageError}
        onLoadMore={() => void highlights.fetchNextPage()}
      />
    </>
  );
}

function HighlightRow({ highlight }: { highlight: ProfileHighlight }) {
  const t = useTranslations('profile');
  const position = usePositionLabel();
  const format = useLibraryFormat();

  return (
    <article aria-label={t('highlightOf', { title: highlight.book.title })} className="flex gap-4">
      <ProfileBookCover book={highlight.book} size="sm" className="w-12 md:w-16" />
      <div className="min-w-0 flex-1">
        <h3 className="font-serif text-xl leading-snug wrap-anywhere">
          <Link
            href={workHref(highlight.book.workRef)}
            className={cn('rounded-(--radius-chip) hover:underline', focusRing)}
          >
            {highlight.book.title}
          </Link>
        </h3>
        <p className="mt-1 text-sm text-muted">
          {position(highlight)} ·{' '}
          <time dateTime={highlight.createdAt}>{format.day(highlight.createdAt)}</time>
        </p>
        <blockquote className="mt-3 border-l-2 border-brass pl-4 font-serif text-lg">
          <CollapsibleText text={highlight.text} />
        </blockquote>
        {highlight.notes.length > 0 ? (
          <ul aria-label={t('notes')} className="mt-3 space-y-2">
            {highlight.notes.map((note) => (
              <li
                key={note.id}
                className="rounded-(--radius-card) bg-surface px-3 py-2 text-[15px]"
              >
                <CollapsibleText text={note.body} />
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </article>
  );
}
