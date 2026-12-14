'use client';

import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import {
  type Annotation,
  type AnnotationList,
  annotationListSchema,
  annotationSchema,
  type CreateAnnotationBody,
  type InheritableVisibility,
  type UpdateAnnotationBody,
} from '@verso/shared';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { LIBRARY_PATH } from '@/features/library/use-add-to-library';
import { api, ApiError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { withVisibility } from './visibility';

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
  const reload = () => {
    // Home shows the latest highlights (SPEC 35).
    void queryClient.invalidateQueries({ queryKey: queryKeys.home });
    return queryClient.invalidateQueries({ queryKey: queryKeys.bookAnnotations(userBookId) });
  };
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

type Pages = InfiniteData<AnnotationList, string | undefined>;

export type LockChange = {
  annotationId: string;
  /** Absent for the lock of the annotation itself. */
  noteId?: string;
  visibility: InheritableVisibility;
};

/** The lock answers at once: the list changes before the server does, and goes back if it fails. */
export function useSetVisibility(userBookId: string) {
  const queryClient = useQueryClient();
  const t = useTranslations();
  const queryKey = queryKeys.bookAnnotations(userBookId);
  const edit = (id: string, change: (annotation: Annotation) => Annotation) =>
    queryClient.setQueryData<Pages>(
      queryKey,
      (data) =>
        data && {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((item) => (item.id === id ? change(item) : item)),
          })),
        },
    );

  return useMutation({
    mutationFn: ({ annotationId, noteId, visibility }: LockChange) =>
      api.patch(
        noteId ? `/api/v1/notes/${noteId}` : `/api/v1/annotations/${annotationId}`,
        annotationSchema,
        { visibility },
      ),
    onMutate: async ({ annotationId, noteId, visibility }) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<Pages>(queryKey);
      edit(annotationId, (item) => withVisibility(item, visibility, noteId));
      return { previous };
    },
    onSuccess: (saved) => edit(saved.id, () => saved),
    onError: (error, _change, context) => {
      queryClient.setQueryData(queryKey, context?.previous);
      void queryClient.invalidateQueries({ queryKey });
      toast.error(
        error instanceof ApiError && error.code === 'RATE_LIMITED'
          ? t('common.rateLimited')
          : t('annotations.lock.error'),
      );
    },
  });
}
