'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { workReviewsResponseSchema } from '@verso/shared';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { workPath } from './use-work';

/** The public reviews of a work, newest first (SPEC 45). */
export function useWorkReviews(ref: string) {
  return useInfiniteQuery({
    queryKey: queryKeys.workReviews(ref),
    queryFn: ({ pageParam, signal }) => {
      const query = pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : '';
      return api.get(`${workPath(ref)}/reviews${query}`, workReviewsResponseSchema, { signal });
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}
