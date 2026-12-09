'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { EmptyState, ErrorState } from '@/components/verso';
import { LIBRARY_PAGE } from './library-layout';
import { type LibraryParams, libraryHref, parseLibraryParams } from './library-params';
import { type LibraryTab, StatusTabs, TagFilter } from './LibraryFilters';
import { LibraryGrid } from './LibraryGrid';
import { LibraryHeader } from './LibraryHeader';
import { LibraryList } from './LibraryList';
import { LoadMore } from './LoadMore';
import { BooksSkeleton, LibrarySkeleton } from './LibrarySkeleton';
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
  const focus = useFocusAfterLeave(books);

  // A filter change replaces the history entry: Back leaves the library.
  const update = (change: Partial<LibraryParams>) =>
    router.replace(libraryHref({ ...params, ...change }), { scroll: false });

  if (library.isPending) {
    return (
      <div className={LIBRARY_PAGE}>
        <p role="status" className="sr-only">
          {t('loading')}
        </p>
        <LibrarySkeleton />
      </div>
    );
  }

  const latest = library.data?.pages.at(-1);
  const tab: LibraryTab = params.status ?? 'ALL';

  return (
    <div ref={focus.root} className={LIBRARY_PAGE}>
      <LibraryHeader
        total={latest?.total}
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
        <StatusTabs counts={latest?.counts} />
        <TagFilter
          tags={latest?.tags ?? []}
          selected={params.tags}
          onChange={(tags) => update({ tags })}
        />
        <TabsContent value={tab} className="mt-2">
          {renderBooks()}
        </TabsContent>
      </Tabs>
    </div>
  );

  function renderBooks() {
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
          <LibraryGrid books={books} onChangeStart={focus.remember} />
        )}
        <LoadMore
          count={books.length}
          hasMore={library.hasNextPage}
          loading={library.isFetchingNextPage}
          failed={library.isFetchNextPageError}
          onLoadMore={() => void library.fetchNextPage()}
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
