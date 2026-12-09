'use client';

import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type CreateTagBody, tagListResponseSchema, tagSchema } from '@verso/shared';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

export const TAGS_PATH = '/api/v1/tags';

export function useTags() {
  return useQuery({
    queryKey: queryKeys.tags,
    queryFn: ({ signal }) => api.get(TAGS_PATH, tagListResponseSchema, { signal }),
  });
}

/** A tag change shows in this list and on every library view. */
export function refreshTagData(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.tags }),
    queryClient.invalidateQueries({ queryKey: queryKeys.libraryAll }),
  ]);
}

export function useCreateTag() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateTagBody) => api.post(TAGS_PATH, tagSchema, body),
    // Awaited, so the mutation stays pending until the list has the new tag.
    onSuccess: () => refreshTagData(queryClient),
  });
}
