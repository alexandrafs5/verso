import { z } from 'zod';
import { SEARCH_QUERY_MAX } from './catalog';
import { LIBRARY_PAGE_MAX, LIBRARY_PAGE_SIZE } from './library';
import { visibilitySchema } from './me';

/** A user search needs at least this many characters (after the optional leading "@"). */
export const USER_SEARCH_MIN = 2;

/** Text of a user search: trimmed, one leading "@" removed, then 2 to `SEARCH_QUERY_MAX` characters. */
export function normalizeUserQuery(raw: string): string {
  const trimmed = raw.trim();
  return (trimmed.startsWith('@') ? trimmed.slice(1) : trimmed).trim();
}

/** Query of `GET /v1/search/users` (SPEC 44). */
export const searchUsersQuerySchema = z.object({
  q: z
    .string()
    .transform(normalizeUserQuery)
    .pipe(z.string().min(USER_SEARCH_MIN).max(SEARCH_QUERY_MAX)),
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(LIBRARY_PAGE_MAX).default(LIBRARY_PAGE_SIZE),
});

export const userSearchItemSchema = z.object({
  id: z.string().min(1),
  username: z.string(),
  name: z.string(),
  image: z.string().nullable(),
  /** Drives the lock badge and nothing else about the profile. */
  profileVisibility: visibilitySchema,
});

export const userSearchResponseSchema = z.object({
  items: z.array(userSearchItemSchema),
  nextCursor: z.string().nullable(),
  /** Every match, whatever the page. */
  total: z.number().int().min(0),
});

export type SearchUsersQuery = z.infer<typeof searchUsersQuerySchema>;
export type UserSearchItem = z.infer<typeof userSearchItemSchema>;
export type UserSearchResponse = z.infer<typeof userSearchResponseSchema>;
