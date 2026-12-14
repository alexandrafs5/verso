'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { libraryStatusSchema } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api-client';
import { applyChangedStatus, refetchCatalogViews } from './library-cache';
import { LIBRARY_PATH } from './use-add-to-library';

export type ChangeEditionVariables = { userBookId: string; editionRef: string };

/** Saves another edition for a book in the library. No optimistic update, as with the status. */
export function useChangeEdition() {
  const queryClient = useQueryClient();
  const t = useTranslations();

  return useMutation({
    mutationFn: ({ userBookId, editionRef }: ChangeEditionVariables) =>
      api.patch(`${LIBRARY_PATH}/${userBookId}`, libraryStatusSchema, { editionRef }),
    onSuccess: (changed) => {
      applyChangedStatus(queryClient, changed);
      toast.success(t('library.editionSaved'));
    },
    onError: (error) => {
      const code = error instanceof ApiError ? error.code : null;
      if (code === 'RATE_LIMITED') {
        toast.error(t('common.rateLimited'));
      } else if (code === 'NOT_FOUND') {
        // The book left the library somewhere else.
        refetchCatalogViews(queryClient);
        toast.error(t('library.statusErrors.notFound'));
      } else if (code === 'EDITION_NOT_IN_WORK') {
        toast.error(t('library.errors.editionNotInWork'));
      } else if (code === 'CATALOG_UNAVAILABLE') {
        toast.error(t('library.errors.unavailable'));
      } else {
        toast.error(t('library.editionError'));
      }
    },
  });
}
