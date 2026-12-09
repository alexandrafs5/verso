'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { libraryStatusSchema, type ProgressStyle } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api-client';
import { applyLoggedProgress } from '../library/library-cache';
import { LIBRARY_PATH } from '../library/use-add-to-library';

export type SetProgressStyleVariables = { userBookId: string; progressStyle: ProgressStyle };

/** Saves the pages/percent toggle for one book as soon as it is switched (DESIGN S9). */
export function useSetProgressStyle() {
  const queryClient = useQueryClient();
  const t = useTranslations();

  return useMutation({
    mutationFn: ({ userBookId, progressStyle }: SetProgressStyleVariables) =>
      api.patch(`${LIBRARY_PATH}/${userBookId}`, libraryStatusSchema, { progressStyle }),
    onSuccess: () => applyLoggedProgress(queryClient),
    onError: (error) => {
      toast.error(
        error instanceof ApiError && error.code === 'RATE_LIMITED'
          ? t('common.rateLimited')
          : t('logProgress.errors.style'),
      );
    },
  });
}
