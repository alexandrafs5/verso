import { z } from 'zod';
import { visibilitySchema } from './me';

export const REVIEW_BODY_MAX = 20_000;

/** Body of `PUT /v1/library/{id}/review` (SPEC 34). A public review answers the spoiler question. */
export const putReviewBodySchema = z
  .object({
    body: z.string().trim().min(1).max(REVIEW_BODY_MAX),
    visibility: visibilitySchema,
    containsSpoilers: z.boolean().nullable(),
  })
  .refine((review) => review.visibility !== 'PUBLIC' || review.containsSpoilers !== null, {
    message: 'A public review must say whether it contains spoilers',
    path: ['containsSpoilers'],
  });

export const reviewSchema = z.object({
  body: z.string(),
  visibility: visibilitySchema,
  containsSpoilers: z.boolean().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const reviewResponseSchema = z.object({ review: reviewSchema.nullable() });

export type PutReviewBody = z.infer<typeof putReviewBodySchema>;
export type Review = z.infer<typeof reviewSchema>;
export type ReviewResponse = z.infer<typeof reviewResponseSchema>;
