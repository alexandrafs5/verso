import { z } from 'zod';
import { profileBookSchema, profileRelationshipSchema } from './profiles';
import { UUID_RE } from './refs';

/** The profile shows at most this many favorites. */
export const FAVORITES_MAX = 4;

/** `PUT /v1/me/favorites` (SPEC 42): the new list, in position order. Local work ids only. */
export const favoritesBodySchema = z
  .object({
    workRefs: z
      .array(z.string().regex(UUID_RE, 'Invalid work id'))
      .max(FAVORITES_MAX, `At most ${FAVORITES_MAX} favorites`),
  })
  .refine((v) => new Set(v.workRefs).size === v.workRefs.length, {
    message: 'A work can be a favorite once',
    path: ['workRefs'],
  });

export const favoritesResponseSchema = z.object({
  favorites: z.array(profileBookSchema).max(FAVORITES_MAX),
});

/** `POST` and `DELETE /v1/users/{username}/follow`: the viewer's new relationship. */
export const followResponseSchema = z.object({
  relationship: profileRelationshipSchema,
});

export type FavoritesBody = z.infer<typeof favoritesBodySchema>;
export type FavoritesResponse = z.infer<typeof favoritesResponseSchema>;
export type FollowResponse = z.infer<typeof followResponseSchema>;

/** One row of a followers, following or requests list (SPEC 43). `id` is the user id. */
export const followListItemSchema = z.object({
  id: z.string().min(1),
  username: z.string(),
  name: z.string(),
  image: z.string().nullable(),
});

/** `GET /v1/users/{username}/followers` and `/following`, newest first. */
export const followListResponseSchema = z.object({
  items: z.array(followListItemSchema),
  nextCursor: z.string().nullable(),
});

export const followRequestItemSchema = followListItemSchema.extend({
  requestId: z.string().min(1),
  createdAt: z.string(),
});

/** `GET /v1/me/follow-requests`, newest first, not paged. */
export const followRequestsResponseSchema = z.object({
  items: z.array(followRequestItemSchema),
});

/** Path param of the accept and decline routes. */
export const followRequestIdParamSchema = z.string().min(1).max(64);

/** Path param of `DELETE /v1/me/followers/{userId}`. */
export const followerIdParamSchema = z.string().min(1).max(255);

export type FollowListItem = z.infer<typeof followListItemSchema>;
export type FollowListResponse = z.infer<typeof followListResponseSchema>;
export type FollowRequestItem = z.infer<typeof followRequestItemSchema>;
export type FollowRequestsResponse = z.infer<typeof followRequestsResponseSchema>;
