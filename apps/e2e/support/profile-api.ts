import type { APIRequestContext } from '@playwright/test';
import { type Json, mutate } from './http';

export type Tab = 'library' | 'reviews' | 'highlights';

export const profilePath = (username: string, tab?: Tab) =>
  `/api/v1/users/${username}${tab ? `/${tab}` : ''}`;

/** A profile header or tab that must answer 200. */
export async function profile(
  request: APIRequestContext,
  username: string,
  tab?: Tab,
): Promise<Json> {
  const res = await request.get(profilePath(username, tab));
  if (!res.ok()) throw new Error(`GET ${profilePath(username, tab)} failed: ${res.status()}`);
  return (await res.json()) as Json;
}

/** The local work id of a book of the signed-in user: favorites take it, not the catalog ref. */
export async function workIdOf(request: APIRequestContext, userBookId: string): Promise<string> {
  const res = await request.get(`/api/v1/library/${userBookId}`);
  if (!res.ok()) throw new Error(`GET book ${userBookId} failed: ${res.status()}`);
  return ((await res.json()) as { workRef: string }).workRef;
}

/** Pins the works, in order, on the signed-in user's profile. */
export async function setFavorites(request: APIRequestContext, workRefs: string[]): Promise<void> {
  await mutate(request, 'PUT', '/api/v1/me/favorites', { workRefs });
}

/** Follows (or requests to follow) a profile as the signed-in user. */
export async function followUser(
  request: APIRequestContext,
  username: string,
): Promise<{ relationship: string }> {
  return (await mutate(request, 'POST', `/api/v1/users/${username}/follow`)) as {
    relationship: string;
  };
}

type UserSearch = {
  items: { id: string; username: string; name: string; profileVisibility: string }[];
  nextCursor: string | null;
  total: number;
};

/** The user search as the signed-in user sees it. */
export async function searchUsers(request: APIRequestContext, q: string): Promise<UserSearch> {
  const res = await request.get(`/api/v1/search/users?q=${encodeURIComponent(q)}`);
  if (!res.ok()) throw new Error(`GET search/users failed: ${res.status()}`);
  return (await res.json()) as UserSearch;
}

/** Sets the profile visibility of the signed-in user. */
export async function setProfileVisibility(
  request: APIRequestContext,
  profileVisibility: 'PUBLIC' | 'PRIVATE',
): Promise<void> {
  await mutate(request, 'PATCH', '/api/v1/me/settings', { profileVisibility });
}
