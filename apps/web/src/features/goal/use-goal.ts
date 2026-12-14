'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type GoalStatus, goalSchema, goalStatusSchema } from '@verso/shared';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

const goalPath = (year: number) => `/api/v1/me/goals/${year}`;

/** The goal of one year with the books finished in it (SPEC 30). */
export function useGoal(year: number) {
  return useQuery({
    queryKey: queryKeys.goal(year),
    queryFn: ({ signal }) => api.get(goalPath(year), goalStatusSchema, { signal }),
  });
}

/** Saving a goal refreshes this screen and the Home goal card. */
export function useSaveGoal(year: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (targetBooks: number) => api.put(goalPath(year), goalSchema, { targetBooks }),
    onSuccess: ({ targetBooks }) => {
      // The answer is the saved value, so the field keeps it even if a refetch fails.
      queryClient.setQueryData<GoalStatus>(queryKeys.goal(year), (old) =>
        old ? { ...old, targetBooks } : old,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.home });
    },
  });
}
