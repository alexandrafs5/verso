import { z } from 'zod';
import { readingDateSchema } from './library';

export const READING_STATES = ['IN_PROGRESS', 'FINISHED', 'ABANDONED'] as const;

export const readingStateSchema = z.enum(READING_STATES);

/** The `{id}` of `/v1/readings/{id}`. */
export const readingIdSchema = z.string().uuid();

/** One read-through of a book (SPEC 28). */
export const readingSchema = z.object({
  id: z.string().uuid(),
  number: z.number().int().min(1),
  state: readingStateSchema,
  startedOn: z.iso.date().nullable(),
  finishedOn: z.iso.date().nullable(),
  currentPage: z.number().int().min(0).nullable(),
  percentBp: z.number().int().min(0).max(10_000),
});

/** `GET /v1/library/{id}/readings`: highest number first, no cursor. */
export const readingsResponseSchema = z.object({ items: z.array(readingSchema) });

/**
 * Body of `PATCH /v1/readings/{id}`: at least one date; `null` clears it. "Not after today" and
 * the state rules depend on stored data: API only.
 */
export const updateReadingBodySchema = z
  .object({
    startedOn: readingDateSchema.nullable().optional(),
    finishedOn: readingDateSchema.nullable().optional(),
  })
  .refine((body) => body.startedOn !== undefined || body.finishedOn !== undefined, {
    message: 'Nothing to change',
  });

export type ReadingState = z.infer<typeof readingStateSchema>;
export type Reading = z.infer<typeof readingSchema>;
export type ReadingsResponse = z.infer<typeof readingsResponseSchema>;
export type UpdateReadingBody = z.infer<typeof updateReadingBodySchema>;
