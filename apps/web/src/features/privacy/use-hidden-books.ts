'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { type HiddenItem, hiddenResponseSchema } from '@verso/shared';
import { LIBRARY_PATH } from '@/features/library/use-add-to-library';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

const HIDDEN_PATH = `${LIBRARY_PATH}/hidden`;

export function useHiddenBooks() {
  return useInfiniteQuery({
    queryKey: queryKeys.hidden,
    queryFn: ({ pageParam, signal }) =>
      api.get(
        pageParam ? `${HIDDEN_PATH}?cursor=${encodeURIComponent(pageParam)}` : HIDDEN_PATH,
        hiddenResponseSchema,
        { signal },
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** A book can arrive on two pages when the list changes between them: keep its first row. */
export function uniqueHidden(pages: { items: HiddenItem[] }[]): HiddenItem[] {
  const books = new Map<string, HiddenItem>();
  for (const book of pages.flatMap((page) => page.items)) {
    if (!books.has(book.userBookId)) books.set(book.userBookId, book);
  }
  return [...books.values()];
}
