'use client';

import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  type BookStatus,
  favoritesResponseSchema,
  followListResponseSchema,
  followRequestsResponseSchema,
  followResponseSchema,
  type ProfileHeader,
  profileHeaderSchema,
  profileHighlightsResponseSchema,
  profileLibraryResponseSchema,
  type ProfileRelationship,
  profileReviewsResponseSchema,
} from '@verso/shared';
import { z } from 'zod';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import type { FollowListKind } from './profile-params';

const usersPath = (username: string): string => `/api/v1/users/${encodeURIComponent(username)}`;

/**
 * `initialHeader` is the visitor view the server rendered (SPEC 46). It is stale at once
 * (`initialDataUpdatedAt: 0`), so the client asks again with the real session.
 */
export function useProfile(username: string, initialHeader?: ProfileHeader) {
  return useQuery({
    queryKey: queryKeys.profile(username),
    queryFn: ({ signal }) => api.get(usersPath(username), profileHeaderSchema, { signal }),
    ...(initialHeader ? { initialData: initialHeader, initialDataUpdatedAt: 0 } : {}),
  });
}

function pagePath(base: string, params: URLSearchParams, cursor: string | undefined): string {
  if (cursor) params.set('cursor', cursor);
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}

/** The library tab, one status at a time. Stays off until the content is open. */
export function useProfileLibrary(username: string, status: BookStatus | null, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: queryKeys.profileTab(username, 'library', status),
    queryFn: ({ pageParam, signal }) =>
      api.get(
        pagePath(
          `${usersPath(username)}/library`,
          new URLSearchParams(status ? { status } : {}),
          pageParam,
        ),
        profileLibraryResponseSchema,
        { signal },
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    // Keeps the sub-tabs and their counts while another status loads.
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useProfileReviews(username: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: queryKeys.profileTab(username, 'reviews', null),
    queryFn: ({ pageParam, signal }) =>
      api.get(
        pagePath(`${usersPath(username)}/reviews`, new URLSearchParams(), pageParam),
        profileReviewsResponseSchema,
        { signal },
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
  });
}

export function useProfileHighlights(username: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: queryKeys.profileTab(username, 'highlights', null),
    queryFn: ({ pageParam, signal }) =>
      api.get(
        pagePath(`${usersPath(username)}/highlights`, new URLSearchParams(), pageParam),
        profileHighlightsResponseSchema,
        { signal },
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
  });
}

/** The header after a follow change: the new relationship and the follower count that goes with it. */
export function withRelationship(
  header: ProfileHeader,
  relationship: ProfileRelationship,
): ProfileHeader {
  const was = header.relationship === 'FOLLOWING';
  const is = relationship === 'FOLLOWING';
  return {
    ...header,
    relationship,
    followerCount: Math.max(0, header.followerCount + (is ? 1 : 0) - (was ? 1 : 0)),
  };
}

/** Follow (or request) and unfollow (or cancel). The answer is the new relationship. */
export function useFollowChange(username: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (action: 'follow' | 'unfollow'): Promise<ProfileRelationship> => {
      const path = `${usersPath(username)}/follow`;
      if (action === 'follow') return (await api.post(path, followResponseSchema)).relationship;
      return (await api.deleteJson(path, followResponseSchema)).relationship;
    },
    onSuccess: (relationship) => {
      queryClient.setQueryData<ProfileHeader>(queryKeys.profile(username), (header) =>
        header ? withRelationship(header, relationship) : header,
      );
      // What the viewer may read changes with the relationship (a private profile closes again).
      void queryClient.invalidateQueries({ queryKey: queryKeys.profileAll(username) });
    },
  });
}

/** Replaces the four favorites of the signed-in user. */
export function useSaveFavorites(username: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (workRefs: string[]) =>
      api.put('/api/v1/me/favorites', favoritesResponseSchema, { workRefs }),
    onSuccess: ({ favorites }) => {
      queryClient.setQueryData<ProfileHeader>(queryKeys.profile(username), (header) =>
        header ? { ...header, favorites } : header,
      );
    },
  });
}

/** The followers or following of a profile, newest first (SPEC 43). Off until the modal opens. */
export function useFollowList(username: string, kind: FollowListKind, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: queryKeys.profileTab(username, kind, null),
    queryFn: ({ pageParam, signal }) =>
      api.get(
        pagePath(`${usersPath(username)}/${kind}`, new URLSearchParams(), pageParam),
        followListResponseSchema,
        { signal },
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
  });
}

/** The owner's pending requests. Not paged. */
export function useFollowRequests(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.followRequests,
    queryFn: ({ signal }) =>
      api.get('/api/v1/me/follow-requests', followRequestsResponseSchema, { signal }),
    enabled,
  });
}

type OwnerAction =
  { kind: 'accept' | 'decline'; requestId: string } | { kind: 'remove'; userId: string };

/** Accept or decline a request, or remove a follower. The counts and both lists refresh. */
export function useOwnerAction(username: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: OwnerAction) => {
      if (action.kind === 'remove') {
        return api.delete(`/api/v1/me/followers/${encodeURIComponent(action.userId)}`);
      }
      return api.post(
        `/api/v1/me/follow-requests/${encodeURIComponent(action.requestId)}/${action.kind}`,
        z.undefined(),
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.followRequests });
      void queryClient.invalidateQueries({ queryKey: queryKeys.profileAll(username) });
    },
  });
}
