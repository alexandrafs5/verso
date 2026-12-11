'use client';

import { useQueries, useQuery } from '@tanstack/react-query';
import { calendarResponseSchema, statsResponseSchema } from '@verso/shared';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import type { DateRange } from './stats-period';

const STATS_PATH = '/api/v1/me/stats';

/** The stats of one period; `{}` is all time. Null asks for nothing. */
export function useStats(range: DateRange | null) {
  const { from, to } = range ?? {};
  return useQuery({
    queryKey: queryKeys.stats(from, to),
    queryFn: ({ signal }) => {
      const query = from && to ? `?${new URLSearchParams({ from, to }).toString()}` : '';
      return api.get(`${STATS_PATH}${query}`, statsResponseSchema, { signal });
    },
    enabled: range !== null,
  });
}

/** The reading days of every year the range touches. */
export function useCalendarDays({ from, to }: { from: string; to: string }) {
  const first = Number(from.slice(0, 4));
  const last = Number(to.slice(0, 4));
  const years = Array.from({ length: last - first + 1 }, (_, i) => first + i);

  const results = useQueries({
    queries: years.map((year) => ({
      queryKey: queryKeys.statsCalendar(year),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        api.get(`${STATS_PATH}/calendar?year=${year}`, calendarResponseSchema, { signal }),
    })),
  });

  return {
    isPending: results.some((r) => r.isPending),
    isError: results.some((r) => r.isError && !r.data),
    days: results.flatMap((r) => r.data?.days ?? []),
    refetch: () => Promise.all(results.map((r) => r.refetch())),
  };
}
