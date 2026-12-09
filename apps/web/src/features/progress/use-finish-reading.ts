'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { libraryStatusSchema } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api-client';
import { applyChangedStatus, refetchCatalogViews } from '../library/library-cache';
import { LIBRARY_PATH } from '../library/use-add-to-library';

/** Finishes the open reading (SPEC 21), from the "Did you finish it?" dialog (SPEC 27). */
export function useFinishReading() {
  const queryClient = useQueryClient();
  const t = useTranslations();

  return useMutation({
    mutationFn: (userBookId: string) =>
      api.post(`${LIBRARY_PATH}/${userBookId}/finish`, libraryStatusSchema),
    onSuccess: (finished) => {
      applyChangedStatus(queryClient, finished);
      toast.success(t('logProgress.finished'));
    },
    onError: (error) => {
      const code = error instanceof ApiError ? error.code : null;
      if (code === 'RATE_LIMITED') {
        toast.error(t('common.rateLimited'));
      } else if (code === 'NOT_FOUND' || code === 'INVALID_TRANSITION') {
        refetchCatalogViews(queryClient);
        toast.error(t('logProgress.errors.finishGone'));
      } else {
        toast.error(t('logProgress.errors.finish'));
      }
    },
  });
}
