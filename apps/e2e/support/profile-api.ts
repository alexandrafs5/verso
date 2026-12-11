import type { APIRequestContext } from '@playwright/test';
import type { Json } from './http';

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
