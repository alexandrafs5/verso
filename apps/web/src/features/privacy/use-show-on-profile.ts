'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { libraryStatusSchema } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { applyLoggedProgress } from '@/features/library/library-cache';
import { LIBRARY_PATH } from '@/features/library/use-add-to-library';
import { api, ApiError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

/** Puts a hidden book back on the own profile (SPEC 44). It reuses `PATCH /v1/library/{id}`. */
export function useShowOnProfile() {
  const queryClient = useQueryClient();
  const t = useTranslations('privacyPage');
  const tCommon = useTranslations('common');

  return useMutation({
    mutationFn: (userBookId: string) =>
      api.patch(`${LIBRARY_PATH}/${userBookId}`, libraryStatusSchema, {
        hiddenFromProfile: false,
      }),
    onSuccess: () => {
      toast.success(t('shown'));
      void queryClient.invalidateQueries({ queryKey: queryKeys.hidden });
      void queryClient.invalidateQueries({ queryKey: queryKeys.bookAll });
      // The own profile and the library lock marks read the same flag.
      void queryClient.invalidateQueries({ queryKey: queryKeys.profileRoot });
      applyLoggedProgress(queryClient);
    },
    onError: (error) => {
      const code = error instanceof ApiError ? error.code : null;
      if (code === 'RATE_LIMITED') toast.error(tCommon('rateLimited'));
      else {
        // A missing book was archived or deleted elsewhere: the list drops it on reload.
        if (code === 'NOT_FOUND')
          void queryClient.invalidateQueries({ queryKey: queryKeys.hidden });
        toast.error(t('showError'));
      }
    },
  });
}
