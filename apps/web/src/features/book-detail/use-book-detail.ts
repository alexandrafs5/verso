'use client';

import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  libraryDetailSchema,
  bookTagsResponseSchema,
  libraryStatusSchema,
  readingSchema,
  readingsResponseSchema,
  sessionListSchema,
  sessionWriteSchema,
  type UpdateReadingBody,
  type UpdateSessionBody,
} from '@verso/shared';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { applyChangedStatus, applyLoggedProgress } from '@/features/library/library-cache';
import { LIBRARY_PATH } from '@/features/library/use-add-to-library';

const SESSIONS_PAGE = 30;

export function useBookDetail(userBookId: string) {
  return useQuery({
    queryKey: queryKeys.book(userBookId),
    queryFn: ({ signal }) =>
      api.get(`${LIBRARY_PATH}/${userBookId}`, libraryDetailSchema, { signal }),
  });
}

export function useReadings(userBookId: string) {
  return useQuery({
    queryKey: queryKeys.bookReadings(userBookId),
    queryFn: ({ signal }) =>
      api.get(`${LIBRARY_PATH}/${userBookId}/readings`, readingsResponseSchema, { signal }),
  });
}

export function useSessions(userBookId: string) {
  return useInfiniteQuery({
    queryKey: queryKeys.bookSessions(userBookId),
    queryFn: ({ pageParam, signal }) => {
      const search = new URLSearchParams({ limit: String(SESSIONS_PAGE) });
      if (pageParam) search.set('cursor', pageParam);
      return api.get(
        `${LIBRARY_PATH}/${userBookId}/sessions?${search.toString()}`,
        sessionListSchema,
        { signal },
      );
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

/** Everything a session or reading write can move: the header, both tabs and the library. */
function refreshBook(client: ReturnType<typeof useQueryClient>): void {
  applyLoggedProgress(client);
}

/** Sets or clears the rating (0-100). */
export function useSetRating(userBookId: string) {
  const queryClient = useQueryClient();
  const t = useTranslations('bookDetail');
  return useMutation({
    // Several quick steps reach the server in the order they were made.
    scope: { id: `rating-${userBookId}` },
    mutationFn: (rating: number | null) =>
      api.patch(`${LIBRARY_PATH}/${userBookId}`, libraryStatusSchema, { rating }),
    onSuccess: () => {
      refreshBook(queryClient);
    },
    onError: (error) => {
      toast.error(
        error instanceof ApiError && error.code === 'RATE_LIMITED'
          ? t('actionError')
          : t('ratingError'),
      );
    },
  });
}

export type LifecycleAction = 'reread' | 'abandon' | 'resume' | 'start-over';

/** The named actions of the "more" menu (SPEC 21). */
export function useLifecycleAction(userBookId: string) {
  const queryClient = useQueryClient();
  const t = useTranslations('bookDetail');
  return useMutation({
    mutationFn: (action: LifecycleAction) =>
      api.post(`${LIBRARY_PATH}/${userBookId}/${action}`, libraryStatusSchema),
    onSuccess: (changed) => {
      applyChangedStatus(queryClient, changed);
    },
    onError: (error) => {
      const code = error instanceof ApiError ? error.code : null;
      if (code === 'INVALID_TRANSITION' || code === 'NOT_FOUND') {
        refreshBook(queryClient);
        toast.error(t('actionGone'));
      } else {
        toast.error(t('actionError'));
      }
    },
  });
}

export function useUpdateSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateSessionBody }) =>
      api.patch(`/api/v1/sessions/${id}`, sessionWriteSchema, body),
    // Errors stay on the mutation: the dialog shows them next to the form.
    onSuccess: () => refreshBook(queryClient),
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'NOT_FOUND') refreshBook(queryClient);
    },
  });
}

export function useDeleteSession() {
  const queryClient = useQueryClient();
  const t = useTranslations('bookDetail.sessions');
  return useMutation({
    mutationFn: (id: string) => api.delete(`/api/v1/sessions/${id}`),
    onSuccess: () => {
      refreshBook(queryClient);
      toast.success(t('deleted'));
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'NOT_FOUND') {
        refreshBook(queryClient);
        toast.error(t('gone'));
      } else {
        toast.error(t('deleteError'));
      }
    },
  });
}

export function useUpdateReading() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateReadingBody }) =>
      api.patch(`/api/v1/readings/${id}`, readingSchema, body),
    onSuccess: () => refreshBook(queryClient),
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'NOT_FOUND') refreshBook(queryClient);
    },
  });
}

/** Saves the full set of tags of the book (SPEC 23). */
export function useSetBookTags(userBookId: string) {
  const queryClient = useQueryClient();
  const t = useTranslations('bookDetail');
  return useMutation({
    mutationFn: (tagIds: string[]) =>
      api.put(`${LIBRARY_PATH}/${userBookId}/tags`, bookTagsResponseSchema, { tagIds }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.tags });
      refreshBook(queryClient);
    },
    onError: () => toast.error(t('tagsError')),
  });
}
