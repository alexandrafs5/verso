'use client';

import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { type LibraryItem, libraryResponseSchema } from '@verso/shared';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { type LibraryParams, librarySearch } from './library-params';

export const LIBRARY_STALE_MS = 60_000;

export function buildLibraryPath(params: LibraryParams, cursor?: string): string {
  const search = librarySearch(params);
  if (cursor) search.set('cursor', cursor);
  const query = search.toString();
  return query ? `/api/v1/library?${query}` : '/api/v1/library';
}

/** A book that moved between two pages can arrive twice: keep its first row (SPEC 22). */
export function uniqueBooks(pages: { items: LibraryItem[] }[]): LibraryItem[] {
  const books = new Map<string, LibraryItem>();
  for (const book of pages.flatMap((page) => page.items)) {
    if (!books.has(book.userBookId)) books.set(book.userBookId, book);
  }
  return [...books.values()];
}

export function useLibrary(params: LibraryParams) {
  return useInfiniteQuery({
    queryKey: queryKeys.library(params.status, params.tags, params.sort),
    queryFn: ({ pageParam, signal }) =>
      api.get(buildLibraryPath(params, pageParam), libraryResponseSchema, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    // Keeps the header, tabs and chips while another tab or sort loads.
    placeholderData: keepPreviousData,
    staleTime: LIBRARY_STALE_MS,
  });
}
