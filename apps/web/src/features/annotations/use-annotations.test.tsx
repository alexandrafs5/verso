import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queryKeys } from '@/lib/query-keys';
import { mockApi } from '../onboarding/test-utils';
import { useDeleteItem } from './use-annotations';

const bookId = '0190f0f0-1234-7abc-8def-000000000001';

afterEach(() => vi.unstubAllGlobals());

describe('annotation writes', () => {
  it('mark Home as stale, because it shows the latest highlights', async () => {
    mockApi({ 'DELETE /api/v1/annotations/a1': () => new Response(null, { status: 204 }) });
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { result } = renderHook(() => useDeleteItem(bookId), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });

    await result.current.mutateAsync({ kind: 'annotation', id: 'a1' });

    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.home });
  });
});
