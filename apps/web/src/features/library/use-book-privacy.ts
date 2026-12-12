'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type LibraryDetail, libraryStatusSchema, type UpdateLibraryBody } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { applyLoggedProgress, refetchCatalogViews } from './library-cache';
import { LIBRARY_PATH } from './use-add-to-library';

export type PrivacyChange = Pick<UpdateLibraryBody, 'hiddenFromProfile' | 'annotationVisibility'>;

/** Hides or shows a book, or sets what its annotations inherit (SPEC 33). */
export function useBookPrivacy(userBookId: string) {
  const queryClient = useQueryClient();
  const t = useTranslations();

  return useMutation({
    mutationFn: (change: PrivacyChange) =>
      api.patch(`${LIBRARY_PATH}/${userBookId}`, libraryStatusSchema, change),
    onSuccess: (_, change) => {
      // The detail shows the new value at once; the reload below confirms it.
      queryClient.setQueryData<LibraryDetail>(queryKeys.book(userBookId), (book) =>
        book ? { ...book, ...change } : book,
      );
      // The library lock mark, the detail and the annotation locks all read these values.
      applyLoggedProgress(queryClient);
      void queryClient.invalidateQueries({ queryKey: queryKeys.hidden });
    },
    onError: (error) => {
      const code = error instanceof ApiError ? error.code : null;
      if (code === 'RATE_LIMITED') {
        toast.error(t('common.rateLimited'));
      } else if (code === 'NOT_FOUND') {
        refetchCatalogViews(queryClient);
        toast.error(t('library.statusErrors.notFound'));
      } else {
        toast.error(t('bookPrivacy.error'));
      }
    },
  });
}
