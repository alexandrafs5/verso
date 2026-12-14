'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type LogSessionBody, sessionWriteSchema } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api-client';
import { applyLoggedProgress } from '../library/library-cache';
import { LIBRARY_PATH } from '../library/use-add-to-library';

export type LogSessionVariables = { userBookId: string; body: LogSessionBody };

/**
 * Logs a reading session (SPEC 26, 27). Errors stay on the mutation: the modal shows them next to
 * the form. The toast and the cache update live here, so they happen even if the modal is gone.
 */
export function useLogSession() {
  const queryClient = useQueryClient();
  const t = useTranslations('logProgress');

  return useMutation({
    mutationFn: ({ userBookId, body }: LogSessionVariables) =>
      api.post(`${LIBRARY_PATH}/${userBookId}/sessions`, sessionWriteSchema, body),
    onSuccess: () => {
      applyLoggedProgress(queryClient);
      toast.success(t('saved'));
    },
    onError: (error) => {
      // The book changed somewhere else: show the card as it is now.
      if (error instanceof ApiError && error.code === 'NO_OPEN_READING') {
        applyLoggedProgress(queryClient);
      }
    },
  });
}
