'use client';

import type { LibraryDetail, SessionItem } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/verso';
import { useLibraryFormat } from '@/features/library/library-format';
import { LogProgress } from '@/features/progress/LogProgress';
import { DeleteSessionDialog } from './DeleteSessionDialog';
import { SessionEditDialog } from './SessionEditDialog';
import { useSessions } from './use-book-detail';

type Editing = { session: SessionItem; opener: HTMLElement | null };

const whole = (bp: number) => Math.round(bp / 100);

/** "150 → 182" in pages, "40% → 52%" in percent, by the scale the session was logged in. */
export function sessionRange(session: SessionItem): { from: string; to: string; pages: boolean } {
  if (session.toPage !== null) {
    return { from: String(session.fromPage ?? 0), to: String(session.toPage), pages: true };
  }
  return {
    from: `${whole(session.fromPercentBp)}%`,
    to: `${whole(session.toPercentBp)}%`,
    pages: false,
  };
}

/** The Sessions tab of S8: every session of the book, newest first (SPEC 28). */
export function SessionsTab({ book }: { book: LibraryDetail }) {
  const t = useTranslations('bookDetail.sessions');
  const tTop = useTranslations('bookDetail');
  const format = useLibraryFormat();
  const sessions = useSessions(book.userBookId);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<Editing | null>(null);
  const [logging, setLogging] = useState(false);
  const logButton = useRef<HTMLButtonElement>(null);
  const items = sessions.data?.pages.flatMap((page) => page.items) ?? [];

  if (sessions.isPending) {
    return (
      <div aria-hidden="true" className="space-y-3">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  if (sessions.isError && items.length === 0) {
    return (
      <ErrorState
        heading={t('heading')}
        description={t('errorBody')}
        retryLabel={tTop('retry')}
        onRetry={() => void sessions.refetch()}
      />
    );
  }

  if (items.length === 0) {
    return (
      <>
        <EmptyState
          headingLevel="h3"
          heading={t('empty')}
          description={t('emptyBody')}
          action={
            book.progress
              ? { label: tTop('logProgress'), onClick: () => setLogging(true) }
              : undefined
          }
        />
        <LogProgress
          open={logging}
          onOpenChange={setLogging}
          book={book}
          returnFocusRef={logButton}
        />
      </>
    );
  }

  return (
    <section aria-label={t('heading')}>
      <ul className="divide-y divide-border">
        {items.map((session) => {
          const range = sessionRange(session);
          const day = format.calendarDay(session.localDate);
          return (
            <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-medium">{day}</p>
                <p className="text-sm text-muted">
                  {t('row', { from: range.from, to: range.to })}
                  {session.pagesRead === null
                    ? null
                    : ` · ${
                        range.pages
                          ? t('pagesRead', { count: session.pagesRead })
                          : t('pointsRead', { count: session.pagesRead })
                      }`}
                  {` · ${t('reading', { number: session.readingNumber })}`}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={t('edit', { date: day })}
                  onClick={(event) => setEditing({ session, opener: event.currentTarget })}
                >
                  {t('editShort')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t('delete', { date: day })}
                  onClick={(event) => setDeleting({ session, opener: event.currentTarget })}
                >
                  {t('deleteShort')}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {sessions.hasNextPage ? (
        <div className="mt-4 flex justify-center">
          <Button
            variant="secondary"
            disabled={sessions.isFetchingNextPage}
            onClick={() => void sessions.fetchNextPage()}
          >
            {t('loadMore')}
          </Button>
        </div>
      ) : null}
      {sessions.isError ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {t('errorBody')}
        </p>
      ) : null}
      {editing ? (
        <SessionEditDialog
          session={editing.session}
          pageCount={book.edition.pageCount}
          returnFocus={editing.opener}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {deleting ? (
        <DeleteSessionDialog
          session={deleting.session}
          day={format.calendarDay(deleting.session.localDate)}
          returnFocus={deleting.opener}
          onClose={() => setDeleting(null)}
        />
      ) : null}
    </section>
  );
}
