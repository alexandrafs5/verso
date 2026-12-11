'use client';

import type { BookStatus, LibraryCounts, ProfileLibraryItem } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { EmptyState, ErrorState } from '@/components/verso';
import { GRID_COLUMNS } from '@/features/library/library-layout';
import { type LibraryTab, StatusTabs } from '@/features/library/LibraryFilters';
import { LibraryRating } from '@/features/library/LibraryRating';
import { ProfileBookCover } from './ProfileBookLink';
import { ProfileLoadMore } from './ProfileLoadMore';
import { TabBodySkeleton } from './ProfileSkeleton';
import { useProfileLibrary } from './use-profile';

/** A book can move between two pages: keep its first row. */
function uniqueItems(pages: { items: ProfileLibraryItem[] }[]): ProfileLibraryItem[] {
  const books = new Map<string, ProfileLibraryItem>();
  for (const book of pages.flatMap((page) => page.items)) {
    if (!books.has(book.workRef)) books.set(book.workRef, book);
  }
  return [...books.values()];
}

/** The Library tab of a profile: status sub-tabs with counts and a grid of covers. */
export function LibraryPanel({
  username,
  status,
  onStatusChange,
}: {
  username: string;
  status: BookStatus | null;
  onStatusChange: (status: BookStatus | null) => void;
}) {
  const t = useTranslations('profile');
  const tStatus = useTranslations('status');
  const tCommon = useTranslations('common');
  const library = useProfileLibrary(username, status, true);
  const latest = library.data?.pages.at(-1);
  const counts: LibraryCounts | undefined = latest?.counts;
  const books = uniqueItems(library.data?.pages ?? []);
  const tab: LibraryTab = status ?? 'ALL';

  if (library.isPending) return <TabBodySkeleton />;
  if (!latest) {
    return (
      <ErrorState
        heading={t('tabErrorHeading')}
        description={t('tabErrorBody')}
        retryLabel={tCommon('retry')}
        onRetry={() => void library.refetch()}
      />
    );
  }

  return (
    <Tabs
      value={tab}
      onValueChange={(next) => onStatusChange(next === 'ALL' ? null : (next as BookStatus))}
    >
      <StatusTabs counts={counts} active={tab} />
      <TabsContent value={tab} className="mt-2">
        {library.isPlaceholderData ? (
          <TabBodySkeleton />
        ) : books.length === 0 ? (
          <EmptyState
            heading={
              status
                ? t('emptyStatusHeading', { status: tStatus(status) })
                : t('emptyBooksHeading')
            }
            description={t('emptyBooksBody')}
            headingLevel="h3"
          />
        ) : (
          <>
            <ul aria-label={t('booksLabel')} className={GRID_COLUMNS}>
              {books.map((book) => (
                <li key={book.workRef} className="min-w-0">
                  <ProfileBookCover book={book} />
                  {book.rating !== null || book.readCount > 1 ? (
                    <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                      <LibraryRating value={book.rating} />
                      {book.readCount > 1 ? (
                        <span className="text-muted tabular-nums">
                          {t('rereads', { count: book.readCount })}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
            <ProfileLoadMore
              hasMore={library.hasNextPage}
              loading={library.isFetchingNextPage}
              failed={library.isFetchNextPageError}
              onLoadMore={() => void library.fetchNextPage()}
            />
          </>
        )}
      </TabsContent>
    </Tabs>
  );
}
