'use client';

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { notificationListResponseSchema, unreadCountResponseSchema } from '@verso/shared';
import { z } from 'zod';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

/** The bell count is polled this often while the tab is visible (SPEC 48). */
export const UNREAD_POLL_MS = 60_000;

export function useUnreadCount() {
  return useQuery({
    queryKey: queryKeys.notificationsCount,
    queryFn: ({ signal }) =>
      api.get('/api/v1/notifications/unread-count', unreadCountResponseSchema, { signal }),
    refetchInterval: UNREAD_POLL_MS,
    // No timer in a hidden tab: it would keep the sleeping API awake for nothing.
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
}

/** Newest first, `limit` per page. The dropdown reads one page of 10, the page pages by 20. */
export function useNotifications(limit: number, enabled = true) {
  return useInfiniteQuery({
    queryKey: queryKeys.notificationsList(limit),
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ limit: String(limit) });
      if (pageParam) params.set('cursor', pageParam);
      return api.get(`/api/v1/notifications?${params.toString()}`, notificationListResponseSchema, {
        signal,
      });
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 0,
    enabled,
  });
}

/** Any change of read state or of the requests refreshes the count and every list. */
function useRefreshAfter() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.notificationsAll });
  };
}

export function useMarkRead() {
  const refresh = useRefreshAfter();
  return useMutation({
    mutationFn: (id: string) =>
      api.post(`/api/v1/notifications/${encodeURIComponent(id)}/read`, z.undefined()),
    onSettled: refresh,
  });
}

export function useMarkAllRead() {
  const refresh = useRefreshAfter();
  return useMutation({
    mutationFn: () => api.post('/api/v1/notifications/read-all', z.undefined()),
    onSettled: refresh,
  });
}

/** Accept or decline the request behind a FOLLOW_REQUEST row (SPEC 43 routes). */
export function useAnswerRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, requestId }: { kind: 'accept' | 'decline'; requestId: string }) =>
      api.post(
        `/api/v1/me/follow-requests/${encodeURIComponent(requestId)}/${kind}`,
        z.undefined(),
      ),
    // A 404 means someone already answered it: the refetch drops the stale row either way.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.notificationsAll });
      void queryClient.invalidateQueries({ queryKey: queryKeys.followRequests });
      void queryClient.invalidateQueries({ queryKey: queryKeys.profileRoot });
    },
  });
}
