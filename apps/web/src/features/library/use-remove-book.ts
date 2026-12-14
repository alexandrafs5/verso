'use client';

import { type QueryClient, useMutation, useQueryClient } from '@tanstack/react-query';
import { libraryStatusSchema } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { applyRemovedBook, refetchCatalogViews } from './library-cache';
import { LIBRARY_PATH } from './use-add-to-library';

/** What changes besides the library and the catalog views: tag counts and the archived list. */
function refreshRemovalData(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: queryKeys.tags });
  void client.invalidateQueries({ queryKey: queryKeys.archived });
  void client.invalidateQueries({ queryKey: queryKeys.hidden });
}

function useRemovalFailure(action: 'archive' | 'delete' | 'restore') {
  const queryClient = useQueryClient();
  const t = useTranslations();

  return (error: unknown) => {
    const code = error instanceof ApiError ? error.code : null;
    if (code === 'RATE_LIMITED') {
      toast.error(t('common.rateLimited'));
    } else if (code === 'NOT_FOUND') {
      // Deleted somewhere else.
      refetchCatalogViews(queryClient);
      refreshRemovalData(queryClient);
      toast.error(t('library.statusErrors.notFound'));
    } else {
      toast.error(t(`removeBook.errors.${action}`));
    }
  };
}

// As with the add, no optimistic update, and the callbacks live here: the toast and the cache
// update happen even when the card or the button that started the write is gone (SPEC 24).

export function useRestoreBook() {
  const queryClient = useQueryClient();
  const t = useTranslations('removeBook');
  const onError = useRemovalFailure('restore');

  return useMutation({
    mutationFn: (userBookId: string) =>
      api.post(`${LIBRARY_PATH}/${userBookId}/restore`, libraryStatusSchema),
    onSuccess: () => {
      refetchCatalogViews(queryClient);
      refreshRemovalData(queryClient);
      toast.success(t('restored'));
    },
    onError,
  });
}

export function useArchiveBook() {
  const queryClient = useQueryClient();
  const t = useTranslations('removeBook');
  const restore = useRestoreBook();
  const onError = useRemovalFailure('archive');

  return useMutation({
    mutationFn: (userBookId: string) =>
      api.post(`${LIBRARY_PATH}/${userBookId}/archive`, libraryStatusSchema),
    onSuccess: (_archived, userBookId) => {
      applyRemovedBook(queryClient, userBookId);
      refreshRemovalData(queryClient);
      toast.success(t('archived'), {
        action: { label: t('undo'), onClick: () => restore.mutate(userBookId) },
      });
    },
    onError,
  });
}

export function useDeleteBook() {
  const queryClient = useQueryClient();
  const t = useTranslations('removeBook');
  const onError = useRemovalFailure('delete');

  return useMutation({
    mutationFn: (userBookId: string) => api.delete(`${LIBRARY_PATH}/${userBookId}`),
    onSuccess: (_nothing, userBookId) => {
      applyRemovedBook(queryClient, userBookId);
      refreshRemovalData(queryClient);
      toast.success(t('deleted'));
    },
    onError,
  });
}
