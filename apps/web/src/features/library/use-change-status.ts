'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type BookStatus, libraryStatusSchema } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api-client';
import { applyChangedStatus, refetchCatalogViews } from './library-cache';
import { LIBRARY_PATH } from './use-add-to-library';

export type ChangeStatusVariables = { userBookId: string; status: BookStatus };

/**
 * Changes the status of a saved book (SPEC 21). No optimistic update, as with the add. The
 * callbacks live here, so the toast and the cache update happen even if the control unmounts.
 */
export function useChangeStatus() {
  const queryClient = useQueryClient();
  const t = useTranslations();

  return useMutation({
    mutationFn: ({ userBookId, status }: ChangeStatusVariables) =>
      api.patch(`${LIBRARY_PATH}/${userBookId}`, libraryStatusSchema, { status }),
    onSuccess: (changed) => {
      applyChangedStatus(queryClient, changed);
      toast.success(t('library.statusChanged', { status: t(`status.${changed.status}`) }));
    },
    onError: (error) => {
      const code = error instanceof ApiError ? error.code : null;
      if (code === 'RATE_LIMITED') {
        toast.error(t('common.rateLimited'));
      } else if (code === 'NOT_FOUND') {
        // The book left the library somewhere else.
        refetchCatalogViews(queryClient);
        toast.error(t('library.statusErrors.notFound'));
      } else {
        toast.error(t('library.statusErrors.generic'));
      }
    },
  });
}
