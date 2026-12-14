import { REVIEW_BODY_MAX, type Visibility } from '@verso/shared';
import { z } from 'zod';

export type ReviewFormValues = {
  body: string;
  visibility: Visibility;
  containsSpoilers: boolean | null;
};

/** The messages are keys of `reviews.form`. */
export const reviewFormSchema = z
  .object({
    body: z.string().trim().min(1, 'bodyRequired').max(REVIEW_BODY_MAX, 'bodyTooLong'),
    visibility: z.enum(['PUBLIC', 'PRIVATE']),
    containsSpoilers: z.boolean().nullable(),
  })
  .refine((values) => values.visibility !== 'PUBLIC' || values.containsSpoilers !== null, {
    message: 'spoilersRequired',
    path: ['containsSpoilers'],
  });
