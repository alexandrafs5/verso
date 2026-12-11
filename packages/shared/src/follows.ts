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
