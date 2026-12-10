'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { annotationListSchema } from '@verso/shared';
import { LIBRARY_PATH } from '@/features/library/use-add-to-library';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

export function useAnnotations(userBookId: string) {
  return useInfiniteQuery({
    queryKey: queryKeys.bookAnnotations(userBookId),
    queryFn: ({ pageParam, signal }) => {
      const search = pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : '';
      return api.get(`${LIBRARY_PATH}/${userBookId}/annotations${search}`, annotationListSchema, {
        signal,
      });
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}
