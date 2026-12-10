'use client';

import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  annotationListSchema,
  annotationSchema,
  type CreateAnnotationBody,
  type UpdateAnnotationBody,
} from '@verso/shared';
import { LIBRARY_PATH } from '@/features/library/use-add-to-library';
import { api, ApiError } from '@/lib/api-client';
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

/** Every write can move the order, the notes or the inherited values: load the list again. */
function useAnnotationWrite<T>(userBookId: string, write: (variables: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  const reload = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.bookAnnotations(userBookId) });
  return useMutation({
    mutationFn: write,
    // Errors stay on the mutation: the dialog shows them next to the form.
    onSuccess: reload,
    onError: (error) => {
      if (error instanceof ApiError && error.status === 404) void reload();
    },
  });
}

export function useCreateAnnotation(userBookId: string) {
  return useAnnotationWrite(userBookId, (body: CreateAnnotationBody) =>
    api.post(`${LIBRARY_PATH}/${userBookId}/annotations`, annotationSchema, body),
  );
}

export function useUpdateAnnotation(userBookId: string) {
  return useAnnotationWrite(
    userBookId,
    ({ id, body }: { id: string; body: UpdateAnnotationBody }) =>
      api.patch(`/api/v1/annotations/${id}`, annotationSchema, body),
  );
}

export function useCreateNote(userBookId: string) {
  return useAnnotationWrite(
    userBookId,
    ({ annotationId, body }: { annotationId: string; body: string }) =>
      api.post(`/api/v1/annotations/${annotationId}/notes`, annotationSchema, { body }),
  );
}

export function useUpdateNote(userBookId: string) {
  return useAnnotationWrite(userBookId, ({ id, body }: { id: string; body: string }) =>
    api.patch(`/api/v1/notes/${id}`, annotationSchema, { body }),
  );
}

export function useDeleteItem(userBookId: string) {
  return useAnnotationWrite(
    userBookId,
    ({ kind, id }: { kind: 'annotation' | 'note'; id: string }) =>
      api.delete(`/api/v1/${kind}s/${id}`),
  );
}
