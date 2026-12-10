'use client';

import { useQuery } from '@tanstack/react-query';
import { homeResponseSchema } from '@verso/shared';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

export const HOME_PATH = '/api/v1/home';

/** The whole Home screen in one request (SPEC 29). */
export function useHome() {
  return useQuery({
    queryKey: queryKeys.home,
    queryFn: ({ signal }) => api.get(HOME_PATH, homeResponseSchema, { signal }),
  });
}
