'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type PutReviewBody, type ReviewResponse, reviewResponseSchema } from '@verso/shared';
import { LIBRARY_PATH } from '@/features/library/use-add-to-library';
import { api, ApiError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

const path = (userBookId: string) => `${LIBRARY_PATH}/${userBookId}/review`;

export function useReview(userBookId: string) {
  return useQuery({
    queryKey: queryKeys.bookReview(userBookId),
    queryFn: ({ signal }) => api.get(path(userBookId), reviewResponseSchema, { signal }),
  });
}

export function useSaveReview(userBookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: PutReviewBody) => api.put(path(userBookId), reviewResponseSchema, body),
    onSuccess: (saved) => {
      queryClient.setQueryData<ReviewResponse>(queryKeys.bookReview(userBookId), saved);
      // The work page list may now include, change or drop this review.
      void queryClient.invalidateQueries({ queryKey: queryKeys.workReviewsAll });
    },
  });
}

export function useDeleteReview(userBookId: string) {
  const queryClient = useQueryClient();
  const queryKey = queryKeys.bookReview(userBookId);
  return useMutation({
    mutationFn: () => api.delete(path(userBookId)),
    onSuccess: () => {
      queryClient.setQueryData<ReviewResponse>(queryKey, { review: null });
      void queryClient.invalidateQueries({ queryKey: queryKeys.workReviewsAll });
    },
    onError: (error) => {
      // Already gone, here or with its book: show what is there now.
      if (error instanceof ApiError && error.status === 404) {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
  });
}
