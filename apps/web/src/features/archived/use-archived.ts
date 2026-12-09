'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { type ArchivedItem, archivedResponseSchema } from '@verso/shared';
import { LIBRARY_PATH } from '@/features/library/use-add-to-library';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

const ARCHIVED_PATH = `${LIBRARY_PATH}/archived`;

export function useArchived() {
  return useInfiniteQuery({
    queryKey: queryKeys.archived,
    queryFn: ({ pageParam, signal }) =>
      api.get(
        pageParam ? `${ARCHIVED_PATH}?cursor=${encodeURIComponent(pageParam)}` : ARCHIVED_PATH,
        archivedResponseSchema,
        { signal },
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** A book can arrive on two pages when the list changes between them: keep its first row. */
export function uniqueArchived(pages: { items: ArchivedItem[] }[]): ArchivedItem[] {
  const books = new Map<string, ArchivedItem>();
  for (const book of pages.flatMap((page) => page.items)) {
    if (!books.has(book.userBookId)) books.set(book.userBookId, book);
  }
  return [...books.values()];
}
