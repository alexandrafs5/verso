import { z } from 'zod';
import { libraryTagSchema, tagColorSchema } from './library';

export const TAG_NAME_MAX = 30;
export const TAGS_PER_USER_MAX = 50;

/** The `{id}` of the `/v1/tags/{id}` routes, and each id of a book's tag set. */
export const tagIdSchema = z.string().uuid();

/** Trimmed, with one space between words, before the length is checked. */
export const tagNameSchema = z
  .string()
  .transform((value) => value.trim().replace(/\s+/g, ' '))
  .pipe(z.string().min(1).max(TAG_NAME_MAX));

/** Body of `POST /v1/tags`. */
export const createTagBodySchema = z.object({
  name: tagNameSchema,
  color: tagColorSchema,
});

/** Body of `PATCH /v1/tags/{id}`: at least one field. */
export const updateTagBodySchema = z
  .object({
    name: tagNameSchema.optional(),
    color: tagColorSchema.optional(),
  })
  .refine((body) => body.name !== undefined || body.color !== undefined, {
    message: 'Nothing to change',
  });

export const tagSchema = libraryTagSchema.extend({
  /** Books that carry the tag, archived ones included. */
  bookCount: z.number().int().min(0),
});

/** `GET /v1/tags`: every tag of the user, by name. No cursor: the count is capped. */
export const tagListResponseSchema = z.object({
  items: z.array(tagSchema),
});

/** Body of `PUT /v1/library/{id}/tags`: the full new set. `[]` removes every tag. */
export const setBookTagsBodySchema = z.object({
  tagIds: z.array(tagIdSchema).max(TAGS_PER_USER_MAX),
});

export const bookTagsResponseSchema = z.object({
  userBookId: z.string().uuid(),
  tags: z.array(libraryTagSchema),
});

export type CreateTagBody = z.infer<typeof createTagBodySchema>;
export type UpdateTagBody = z.infer<typeof updateTagBodySchema>;
export type Tag = z.infer<typeof tagSchema>;
export type TagListResponse = z.infer<typeof tagListResponseSchema>;
export type SetBookTagsBody = z.infer<typeof setBookTagsBodySchema>;
export type BookTagsResponse = z.infer<typeof bookTagsResponseSchema>;
