'use client';

import {
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  type ImportJobDto,
  importItemsResponseSchema,
  importJobSchema,
  type ImportMappingBody,
  latestImportResponseSchema,
  type ResolveImportItemBody,
  resolveImportItemResponseSchema,
} from '@verso/shared';
import { api, ApiError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

export const IMPORTS_PATH = '/api/v1/imports';
export const POLL_MS = 3_000;

const isWorking = (job: ImportJobDto | null | undefined): boolean =>
  job?.status === 'QUEUED' || job?.status === 'RUNNING';

/** The newest job, polled while the worker has it (SPEC 56). */
export function useLatestImport() {
  return useQuery({
    queryKey: queryKeys.importLatest,
    queryFn: ({ signal }) =>
      api.get(`${IMPORTS_PATH}/latest`, latestImportResponseSchema, { signal }),
    refetchInterval: (query) => (isWorking(query.state.data?.job) ? POLL_MS : false),
  });
}

const storeJob = (queryClient: QueryClient, job: ImportJobDto) =>
  queryClient.setQueryData(queryKeys.importLatest, { job });

export function useUploadImport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.set('file', file);
      return api.post(`${IMPORTS_PATH}/goodreads`, importJobSchema, form);
    },
    onSuccess: (job) => storeJob(queryClient, job),
  });
}

export function useSaveMapping(jobId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ImportMappingBody) =>
      api.put(`${IMPORTS_PATH}/${jobId}/mapping`, importJobSchema, body),
    onSuccess: (job) => storeJob(queryClient, job),
    // Started or replaced in another tab: show the job as it is now.
    onError: (error) => {
      const code = error instanceof ApiError ? error.code : null;
      if (code === 'IMPORT_NOT_AWAITING_MAPPING' || code === 'IMPORT_NOT_FOUND') {
        return queryClient.invalidateQueries({ queryKey: queryKeys.importLatest });
      }
    },
  });
}

export function useReviewItems(jobId: string) {
  return useInfiniteQuery({
    queryKey: queryKeys.importReview(jobId),
    queryFn: ({ pageParam, signal }) =>
      api.get(
        `${IMPORTS_PATH}/${jobId}/items?status=NEEDS_REVIEW${pageParam ? `&cursor=${pageParam}` : ''}`,
        importItemsResponseSchema,
        { signal },
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useResolveItem(jobId: string) {
  const queryClient = useQueryClient();
  const reload = () => queryClient.invalidateQueries({ queryKey: queryKeys.importReview(jobId) });
  const mutation = useMutation({
    mutationFn: ({ itemId, body }: { itemId: string; body: ResolveImportItemBody }) =>
      api.post(
        `${IMPORTS_PATH}/${jobId}/items/${itemId}/resolve`,
        resolveImportItemResponseSchema,
        body,
      ),
    onSuccess: async ({ job }) => {
      storeJob(queryClient, job);
      // The book is new in the library, on Home and in the tag counts.
      void queryClient.invalidateQueries({ queryKey: queryKeys.libraryAll });
      void queryClient.invalidateQueries({ queryKey: queryKeys.home });
      void queryClient.invalidateQueries({ queryKey: queryKeys.tags });
      await reload();
    },
  });
  return { ...mutation, reload };
}
