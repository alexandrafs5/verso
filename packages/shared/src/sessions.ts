import { z } from 'zod';

export const SESSION_PAGE_SIZE = 30;
export const SESSION_PAGE_MAX = 60;

/** A real calendar date, year 0001 or later (Postgres has no year 0). */
const localDateSchema = z.iso.date().refine((v) => !v.startsWith('0000'), {
  message: 'Invalid date',
});

const pageSchema = z.number().int().min(0);
const percentBpSchema = z.number().int().min(0).max(10_000);

/**
 * Body of `POST /v1/library/{id}/sessions` (SPEC 26): the new position, as a page or as basis
 * points, never both. "Not after today" depends on the user's time zone: API only.
 */
export const logSessionBodySchema = z
  .object({
    localDate: localDateSchema.optional(),
    page: pageSchema.optional(),
    percentBp: percentBpSchema.optional(),
  })
  .refine((body) => (body.page === undefined) !== (body.percentBp === undefined), {
    message: 'Send exactly one of page and percentBp',
  });

/** Body of `PATCH /v1/sessions/{id}`: at least one field, and not both of page and percentBp. */
export const updateSessionBodySchema = z
  .object({
    localDate: localDateSchema.optional(),
    page: pageSchema.optional(),
    percentBp: percentBpSchema.optional(),
  })
  .refine((body) => body.page === undefined || body.percentBp === undefined, {
    message: 'Send only one of page and percentBp',
  })
  .refine(
    (body) =>
      body.localDate !== undefined || body.page !== undefined || body.percentBp !== undefined,
    { message: 'Nothing to change' },
  );

/** Query of `GET /v1/library/{id}/sessions`. */
export const sessionListQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(SESSION_PAGE_MAX).default(SESSION_PAGE_SIZE),
});

/** The `{id}` of `/v1/sessions/{id}`. */
export const sessionIdSchema = z.string().uuid();

export const sessionItemSchema = z.object({
  id: z.string().uuid(),
  readingNumber: z.number().int().min(1),
  localDate: z.string(),
  fromPage: z.number().int().nullable(),
  toPage: z.number().int().nullable(),
  fromPercentBp: z.number().int(),
  toPercentBp: z.number().int(),
  pagesRead: z.number().int().nullable(),
});

export const sessionListSchema = z.object({
  items: z.array(sessionItemSchema),
  nextCursor: z.string().nullable(),
});

export const streakSchema = z.object({
  current: z.number().int().min(0),
  longest: z.number().int().min(0),
  last7: z.array(z.object({ date: z.string(), read: z.boolean() })).length(7),
});

/** Answer of `POST /v1/library/{id}/sessions` and `PATCH /v1/sessions/{id}`. */
export const sessionWriteSchema = z.object({
  session: sessionItemSchema,
  reading: z.object({
    number: z.number().int().min(1),
    percentBp: z.number().int(),
    currentPage: z.number().int().nullable(),
    pageCount: z.number().int().nullable(),
  }),
  suggestFinish: z.boolean(),
  streak: streakSchema,
});

export type LogSessionBody = z.infer<typeof logSessionBodySchema>;
export type UpdateSessionBody = z.infer<typeof updateSessionBodySchema>;
export type SessionListQuery = z.infer<typeof sessionListQuerySchema>;
export type SessionItem = z.infer<typeof sessionItemSchema>;
export type SessionList = z.infer<typeof sessionListSchema>;
export type Streak = z.infer<typeof streakSchema>;
export type SessionWrite = z.infer<typeof sessionWriteSchema>;
