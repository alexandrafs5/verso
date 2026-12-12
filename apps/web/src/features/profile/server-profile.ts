import { cache } from 'react';
import { type ProfileHeader, profileHeaderSchema } from '@verso/shared';

/** What the server learned about a profile as a visitor (SPEC 46). */
export type ServerProfile =
  | { status: 'ok'; header: ProfileHeader }
  | { status: 'not-found' }
  /** Timeout, 5xx, network error or an unreadable body. The client takes over. */
  | { status: 'unavailable' };

/** Render Free sleeps; a shared link must not hang on a cold API. */
export const SERVER_FETCH_TIMEOUT_MS = 4000;

const apiUrl = (): string => process.env['API_URL'] ?? 'http://localhost:4000';

/** `GET /api/v1/users/{username}` with no cookies, so the answer is always the visitor view. */
export async function fetchServerProfile(username: string): Promise<ServerProfile> {
  try {
    const response = await fetch(`${apiUrl()}/api/v1/users/${encodeURIComponent(username)}`, {
      cache: 'no-store',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(SERVER_FETCH_TIMEOUT_MS),
    });
    if (response.status === 404) return { status: 'not-found' };
    if (!response.ok) return { status: 'unavailable' };
    const parsed = profileHeaderSchema.safeParse(await response.json());
    return parsed.success ? { status: 'ok', header: parsed.data } : { status: 'unavailable' };
  } catch {
    return { status: 'unavailable' };
  }
}

/** One request per render, shared by `generateMetadata`, the page and the image. */
export const getServerProfile = cache(fetchServerProfile);
