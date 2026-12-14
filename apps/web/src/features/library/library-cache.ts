import type { InfiniteData, Query, QueryClient } from '@tanstack/react-query';
import type {
  AddToLibraryResponse,
  AuthorDetail,
  LibraryStatus,
  SearchBooksResponse,
  SeriesDetail,
  WorkDetail,
  WorkSummary,
} from '@verso/shared';
import { queryKeys } from '@/lib/query-keys';

type Added = AddToLibraryResponse;

/** How one write changes the books of a cached view. Books it does not concern stay as they are. */
type Edit = {
  row: <T extends WorkSummary>(row: T) => T;
  work: (work: WorkDetail, routeRef: string) => WorkDetail;
};

const toStatus = ({ userBookId, status, readCount, editionRef }: Added) => ({
  userBookId,
  status,
  readCount,
  editionRef,
});

/** An added book is found by the refs it was shown under, and linked to its saved work. */
function addedEdit(refs: Set<string>, added: Added): Edit {
  return {
    row: (row) =>
      refs.has(row.ref) ? { ...row, ref: added.workRef, libraryStatus: toStatus(added) } : row,
    work: (work, routeRef) =>
      refs.has(work.ref) || refs.has(routeRef) ? { ...work, libraryStatus: toStatus(added) } : work,
  };
}

/** A saved book is found by its id: one book can appear under several refs. */
function changedEdit(changed: LibraryStatus): Edit {
  const patch = <T extends { libraryStatus: LibraryStatus | null }>(book: T): T =>
    book.libraryStatus?.userBookId === changed.userBookId
      ? { ...book, libraryStatus: changed }
      : book;
  return { row: patch, work: patch };
}

/**
 * Queries whose data carries a library status. The work editions share the work key prefix and
 * carry none.
 */
function isCatalogView({ queryKey: [scope, kind, , extra] }: Query): boolean {
  // The user search (SPEC 44) shares the scope and carries no library status.
  if (scope === 'search') return kind === 'books';
  if (scope !== 'catalog') return false;
  return kind === 'author' || kind === 'series' || (kind === 'work' && extra !== 'editions');
}

function patchData(query: Query, data: unknown, edit: Edit): unknown {
  const [scope, kind, id] = query.queryKey;
  if (scope === 'search') {
    const search = data as InfiniteData<SearchBooksResponse>;
    return {
      ...search,
      pages: search.pages.map((page) => ({
        ...page,
        items: page.items.map(edit.row),
        moreMatches: page.moreMatches.map(edit.row),
      })),
    };
  }
  if (kind === 'work') return edit.work(data as WorkDetail, String(id));
  const list = data as AuthorDetail | SeriesDetail;
  const patched = { ...list, works: list.works.map(edit.row) };
  return 'moreWorks' in patched
    ? { ...patched, moreWorks: patched.moreWorks.map(edit.row) }
    : patched;
}

/** Writes the book into one cached view and leaves it stale for the next visit. */
function patchQuery(client: QueryClient, query: Query, edit: Edit): void {
  if (query.state.data === undefined) return;
  client.setQueryData(query.queryKey, (data: unknown) =>
    data === undefined ? data : patchData(query, data, edit),
  );
  // Writing data marks it fresh, so invalidate after, without a request now.
  void client.invalidateQueries({ queryKey: query.queryKey, exact: true, refetchType: 'none' });
}

/**
 * A request already on its way (for example "Load more") rebuilds its data from before the write
 * and would drop it. Writes it again when each of those requests ends.
 */
function patchAfterFetch(client: QueryClient, views: Query[], patch: (query: Query) => void): void {
  const pending = new Set(views.filter((query) => query.state.fetchStatus !== 'idle'));
  if (pending.size === 0) return;
  const unsubscribe = client.getQueryCache().subscribe(({ query }) => {
    if (!pending.has(query) || query.state.fetchStatus !== 'idle') return;
    pending.delete(query);
    if (pending.size === 0) unsubscribe();
    patch(query);
  });
}

/** Writes into every cached catalog view, so each screen shows it without a new request. */
function patchCatalogViews(client: QueryClient, edit: Edit): void {
  const patch = (query: Query) => patchQuery(client, query, edit);
  const views = client.getQueryCache().findAll({ predicate: isCatalogView });
  views.forEach(patch);
  patchAfterFetch(client, views, patch);
}

/**
 * A library list is filtered, sorted and counted by the server, so it reloads instead of being
 * patched (SPEC 22): the one on screen now, the others on their next visit.
 */
function reloadLibrary(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: queryKeys.libraryAll });
  // Book detail (S8) shows the same books: status, progress, edition and tags (SPEC 28).
  void client.invalidateQueries({ queryKey: queryKeys.bookAll });
  // Home shows the books being read, the streak, the goal and the month (SPEC 29).
  void client.invalidateQueries({ queryKey: queryKeys.home });
}

/**
 * Shows an added book everywhere (SPEC 20). `requestedRefs` are the refs the book was shown under
 * before the add.
 */
export function applyAddedBook(client: QueryClient, requestedRefs: string[], added: Added): void {
  patchCatalogViews(client, addedEdit(new Set([...requestedRefs, added.workRef]), added));
  reloadLibrary(client);
}

/** Shows the new status of a saved book everywhere (SPEC 21). */
export function applyChangedStatus(client: QueryClient, changed: LibraryStatus): void {
  patchCatalogViews(client, changedEdit(changed));
  reloadLibrary(client);
}

/** Takes an archived or deleted book out of every cached view (SPEC 24). */
export function applyRemovedBook(client: QueryClient, userBookId: string): void {
  const patch = <T extends { libraryStatus: LibraryStatus | null }>(book: T): T =>
    book.libraryStatus?.userBookId === userBookId ? { ...book, libraryStatus: null } : book;
  patchCatalogViews(client, { row: patch, work: patch });
  reloadLibrary(client);
}

/** The server knows a status the cache does not: load the catalog views and the library again. */
export function refetchCatalogViews(client: QueryClient): void {
  void client.invalidateQueries({ predicate: isCatalogView });
  reloadLibrary(client);
}

/** A logged session or a saved progress style moves the progress of the library cards (SPEC 27). */
export function applyLoggedProgress(client: QueryClient): void {
  reloadLibrary(client);
}
