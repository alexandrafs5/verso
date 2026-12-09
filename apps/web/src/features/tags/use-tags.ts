'use client';

import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type CreateTagBody,
  tagListResponseSchema,
  tagSchema,
  type UpdateTagBody,
} from '@verso/shared';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api-client';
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

/** What a failed change of an existing tag shows. A taken name belongs under the field instead. */
function useTagFailure(fallback: 'save' | 'delete') {
  const queryClient = useQueryClient();
  const t = useTranslations('tagsPage');
  const tCommon = useTranslations('common');

  return (error: unknown) => {
    const code = error instanceof ApiError ? error.code : null;
    if (code === 'TAG_NAME_TAKEN') return;
    if (code === 'NOT_FOUND') {
      // Deleted somewhere else.
      void refreshTagData(queryClient);
      toast.error(t('gone'));
    } else if (code === 'RATE_LIMITED') {
      toast.error(tCommon('rateLimited'));
    } else {
      toast.error(t(`errors.${fallback}`));
    }
  };
}

export function useUpdateTag(id: string) {
  const queryClient = useQueryClient();
  const onError = useTagFailure('save');
  return useMutation({
    mutationFn: (body: UpdateTagBody) => api.patch(`${TAGS_PATH}/${id}`, tagSchema, body),
    onSuccess: () => refreshTagData(queryClient),
    onError,
  });
}

export function useDeleteTag(id: string) {
  const queryClient = useQueryClient();
  const t = useTranslations('tagsPage');
  const onError = useTagFailure('delete');
  return useMutation({
    mutationFn: () => api.delete(`${TAGS_PATH}/${id}`),
    // Here and not at the call: the row is gone once the list has reloaded.
    onSuccess: () => {
      toast.success(t('deleted'));
      return refreshTagData(queryClient);
    },
    onError,
  });
}
