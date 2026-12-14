'use client';

import { useQuery } from '@tanstack/react-query';
import { workDetailSchema } from '@verso/shared';
import { useLocale } from 'next-intl';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

export const CATALOG_STALE_MS = 5 * 60_000;

export const workPath = (ref: string): string => `/api/v1/works/${encodeURIComponent(ref)}`;

export function useWork(ref: string) {
  const locale = useLocale();
  return useQuery({
    queryKey: queryKeys.work(ref, locale),
    queryFn: ({ signal }) =>
      api.get(`${workPath(ref)}?locale=${locale}`, workDetailSchema, { signal }),
    staleTime: CATALOG_STALE_MS,
  });
}
