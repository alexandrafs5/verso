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

export const WORK_REVIEWS_PAGE_SIZE = 10;
export const WORK_REVIEWS_PAGE_MAX = 30;

/** Query of `GET /v1/works/{ref}/reviews` (SPEC 45). */
export const workReviewsQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(WORK_REVIEWS_PAGE_MAX).default(WORK_REVIEWS_PAGE_SIZE),
});

/** A public review on the work page, from a public profile (SPEC 45). */
export const workReviewSchema = z.object({
  id: z.string().uuid(),
  author: z.object({
    username: z.string(),
    name: z.string(),
    image: z.string().nullable(),
  }),
  /** The author's rating of the book, 0..100. */
  rating: z.number().int().min(0).max(100).nullable(),
  body: z.string(),
  containsSpoilers: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const workReviewsResponseSchema = z.object({
  items: z.array(workReviewSchema),
  nextCursor: z.string().nullable(),
});

export type WorkReviewsQuery = z.infer<typeof workReviewsQuerySchema>;
export type WorkReview = z.infer<typeof workReviewSchema>;
export type WorkReviewsResponse = z.infer<typeof workReviewsResponseSchema>;
