'use client';

import type { LibraryResponse } from '@verso/shared';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { BackButton } from '@/components/shell/BackButton';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { EmptyState, ErrorState } from '@/components/verso';
import { LIBRARY_PAGE } from './library-layout';
import { type LibraryParams, libraryHref, parseLibraryParams } from './library-params';
import { type LibraryTab, StatusTabs, TagFilter } from './LibraryFilters';
import { LibraryGrid } from './LibraryGrid';
import { LogProgressHost } from '@/features/progress/LogProgressHost';
import { LibraryHeader } from './LibraryHeader';
import { LibraryList } from './LibraryList';
import { LibraryLoading } from './LibraryLoading';
import { LoadMore } from './LoadMore';
import { BooksSkeleton } from './LibrarySkeleton';
import { useLibraryView } from './library-view';
import { useFocusAfterLeave } from './use-focus-after-leave';
import { uniqueBooks, useLibrary } from './use-library';

/** S7 My library (SPEC 22). The URL holds the tab, the tags and the sort. */
export function LibraryPage() {
  const t = useTranslations('libraryPage');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const params = parseLibraryParams(new URLSearchParams(useSearchParams().toString()));
  const library = useLibrary(params);
  const view = useLibraryView();
  const books = uniqueBooks(library.data?.pages ?? []);
  const focus = useFocusAfterLeave(books, library.hasNextPage);

  const latest = library.data?.pages.at(-1);
  // The last total, counts and tags that arrived: a failed tab, tag or sort change keeps them, so
  // the user can still move away from it.
  const [lastMeta, setLastMeta] = useState<LibraryResponse>();
  if (latest && !library.isPlaceholderData && latest !== lastMeta) setLastMeta(latest);
  const meta = latest ?? lastMeta;

  // A filter change replaces the history entry: Back leaves the library.
  const update = (change: Partial<LibraryParams>) =>
    router.replace(libraryHref({ ...params, ...change }), { scroll: false });

  if (library.isPending && !meta) return <LibraryLoading />;

  const tab: LibraryTab = params.status ?? 'ALL';

  return (
    <LogProgressHost>
      <div ref={focus.root} className={LIBRARY_PAGE}>
        <BackButton className="mb-4" />
        <LibraryHeader
          total={meta?.total}
          sort={params.sort}
          onSortChange={(sort) => update({ sort })}
        />
        <Tabs
          value={tab}
          onValueChange={(next) =>
            update({ status: next === 'ALL' ? null : (next as LibraryParams['status']) })
          }
          className="mt-6"
        >
          <StatusTabs counts={meta?.counts} active={tab} />
          <TagFilter
            tags={meta?.tags ?? []}
            selected={params.tags}
            onChange={(tags) => update({ tags })}
          />
          <TabsContent value={tab} className="mt-2">
            {renderBooks()}
          </TabsContent>
        </Tabs>
      </div>
    </LogProgressHost>
  );

  function renderBooks() {
    // A retry of a failed change.
    if (library.isPending) return <BooksSkeleton />;
    if (!latest) {
      return (
        <ErrorState
          heading={t('errorHeading')}
          description={t('errorBody')}
          retryLabel={tCommon('retry')}
          onRetry={() => void library.refetch()}
        />
      );
    }
    // The books on screen belong to the previous tab or sort.
    if (library.isPlaceholderData) return <BooksSkeleton />;
    if (books.length === 0) return renderEmpty(latest.total);
    return (
      <>
        {view === 'list' ? (
          <LibraryList books={books} sort={params.sort} />
        ) : (
          <LibraryGrid books={books} tags={meta?.tags ?? []} onChangeStart={focus.remember} />
        )}
        <LoadMore
          count={books.length}
          hasMore={library.hasNextPage}
          loading={library.isFetchingNextPage}
          failed={library.isFetchNextPageError}
          onLoadMore={() => {
            focus.rememberLoadMore();
            void library.fetchNextPage();
          }}
        />
      </>
    );
  }

  function renderEmpty(total: number) {
    const addBook = { label: t('addBook'), onClick: () => router.push('/search') };
    if (total === 0) {
      return (
        <EmptyState heading={t('emptyHeading')} description={t('emptyBody')} action={addBook} />
      );
    }
    if (params.tags.length > 0) {
      return (
        <EmptyState
          heading={t('emptyTagsHeading')}
          description={t('emptyTagsBody')}
          action={{ label: t('clearTags'), onClick: () => update({ tags: [] }) }}
        />
      );
    }
    return <TabEmpty status={params.status} action={addBook} />;
  }
}

function TabEmpty({
  status,
  action,
}: {
  status: LibraryParams['status'];
  action: { label: string; onClick: () => void };
}) {
  const t = useTranslations();
  return (
    <EmptyState
      heading={t('libraryPage.emptyTabHeading', {
        status: status ? t(`status.${status}`) : t('libraryPage.all'),
      })}
      description={t('libraryPage.emptyTabBody')}
      action={action}
    />
  );
}
