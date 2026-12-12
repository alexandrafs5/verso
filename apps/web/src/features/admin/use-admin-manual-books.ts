'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type AdminMergeBody,
  adminManualBookDetailSchema,
  adminManualBookListSchema,
  adminMergeResultSchema,
} from '@verso/shared';
import { z } from 'zod';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

const BASE = '/api/v1/admin/manual-books';
const pathOf = (workRef: string, action?: string) =>
  `${BASE}/${encodeURIComponent(workRef)}${action ? `/${action}` : ''}`;

export function useAdminManualBooks() {
  return useQuery({
    queryKey: queryKeys.adminManualBooks('PENDING'),
    queryFn: ({ signal }) =>
      api.get(`${BASE}?status=PENDING`, adminManualBookListSchema, { signal }),
    staleTime: 0,
  });
}

export function useAdminManualBook(workRef: string) {
  return useQuery({
    queryKey: queryKeys.adminManualBook(workRef),
    queryFn: ({ signal }) => api.get(pathOf(workRef), adminManualBookDetailSchema, { signal }),
    staleTime: 0,
    retry: false,
  });
}

/** Any decision changes the queue, so every admin query is stale afterwards. */
function useRefreshAfter() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.adminAll });
  };
}

export function useApproveManualBook(workRef: string) {
  const refresh = useRefreshAfter();
  return useMutation({
    mutationFn: () => api.post(pathOf(workRef, 'approve'), z.undefined()),
    onSettled: refresh,
  });
}

export function useRejectManualBook(workRef: string) {
  const refresh = useRefreshAfter();
  return useMutation({
    mutationFn: () => api.post(pathOf(workRef, 'reject'), z.undefined()),
    onSettled: refresh,
  });
}

export function useMergeManualBook(workRef: string) {
  const refresh = useRefreshAfter();
  return useMutation({
    mutationFn: (body: AdminMergeBody) =>
      api.post(pathOf(workRef, 'merge'), adminMergeResultSchema, body),
    onSettled: refresh,
  });
}
