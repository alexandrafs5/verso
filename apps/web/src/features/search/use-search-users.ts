'use client';

import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import {
  normalizeUserQuery,
  searchUsersQuerySchema,
  userSearchResponseSchema,
  USER_SEARCH_MIN,
} from '@verso/shared';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

export const USER_SEARCH_STALE_MS = 60_000;

type Params = {
  q: string;
  /** Keep the last results on screen while a new query loads. */
  keepPrevious?: boolean;
};

/** The normalized text when it is a valid user search (2 or more characters), otherwise null. */
export function parseUserQuery(raw: string): string | null {
  const q = normalizeUserQuery(raw);
  if (q.length < USER_SEARCH_MIN) return null;
  return searchUsersQuerySchema.safeParse({ q }).success ? q : null;
}

export function buildUserSearchPath(q: string, cursor?: string): string {
  const params = new URLSearchParams({ q });
  if (cursor) params.set('cursor', cursor);
  return `/api/v1/search/users?${params.toString()}`;
}

export function useSearchUsers({ q, keepPrevious }: Params) {
  const query = parseUserQuery(q);
  return useInfiniteQuery({
    queryKey: queryKeys.searchUsers(query ?? ''),
    queryFn: ({ pageParam, signal }) =>
      api.get(buildUserSearchPath(query as string, pageParam), userSearchResponseSchema, {
        signal,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: query !== null,
    placeholderData: keepPrevious ? keepPreviousData : undefined,
    staleTime: USER_SEARCH_STALE_MS,
  });
}
