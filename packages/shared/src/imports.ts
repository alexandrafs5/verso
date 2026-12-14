import { z } from 'zod';
import { bookStatusSchema, tagColorSchema } from './library';

/** Limits of `POST /v1/imports/goodreads` (SPEC 54). */
export const IMPORT_MAX_FILE_BYTES = 5 * 1024 * 1024;
export const IMPORT_MAX_ROWS = 5000;

export const IMPORT_JOB_STATUSES = [
  'AWAITING_MAPPING',
  'QUEUED',
  'RUNNING',
  'COMPLETED',
  'FAILED',
] as const;
export const importJobStatusSchema = z.enum(IMPORT_JOB_STATUSES);

/** Where one Goodreads shelf goes: a Verso status or a tag. */
export const shelfTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('STATUS'), status: bookStatusSchema }).strict(),
  z.object({ kind: z.literal('TAG'), color: tagColorSchema.optional() }).strict(),
]);
export type ShelfTargetDto = z.infer<typeof shelfTargetSchema>;

/** Body of `PUT /v1/imports/{id}/mapping`. Keys are shelf keys. */
export const importMappingBodySchema = z
  .object({ mapping: z.record(z.string().min(1).max(200), shelfTargetSchema) })
  .strict();
export type ImportMappingBody = z.infer<typeof importMappingBodySchema>;

/** Path param `{id}` of the import routes. */
export const importIdParamSchema = z.string().uuid();

export const detectedShelfSchema = z.object({
  key: z.string(),
  name: z.string(),
  count: z.number().int().min(1),
  exclusive: z.boolean(),
});
export type DetectedShelf = z.infer<typeof detectedShelfSchema>;

export const importJobSchema = z.object({
  id: z.string(),
  source: z.literal('GOODREADS'),
  status: importJobStatusSchema,
  totalRows: z.number().int().min(0),
  processedRows: z.number().int().min(0),
  importedCount: z.number().int().min(0),
  needsReviewCount: z.number().int().min(0),
  skippedCount: z.number().int().min(0),
  error: z.string().nullable(),
  finishedAt: z.string().nullable(),
  createdAt: z.string(),
  /** A finished job whose items the cleanup already deleted (SPEC 56). */
  reviewExpired: z.boolean(),
  shelves: z.array(detectedShelfSchema.extend({ target: shelfTargetSchema })),
});
export type ImportJobDto = z.infer<typeof importJobSchema>;

/** `GET /v1/imports/latest` (SPEC 56). */
export const latestImportResponseSchema = z.object({ job: importJobSchema.nullable() });
export type LatestImportResponse = z.infer<typeof latestImportResponseSchema>;

export const IMPORT_REVIEW_REASONS = ['NO_MATCH', 'PROVIDER_UNAVAILABLE', 'IMPORT_ERROR'] as const;

export const importReviewItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  author: z.string(),
  /** ISBN13, else ISBN10. */
  isbn: z.string().nullable(),
  /** The Exclusive Shelf as written in the file. */
  shelf: z.string(),
  reason: z.enum(IMPORT_REVIEW_REASONS),
});
export type ImportReviewItem = z.infer<typeof importReviewItemSchema>;

export const IMPORT_ITEMS_PAGE_SIZE = 20;

/** Query of `GET /v1/imports/{id}/items`. The cursor is the last `rowIndex` seen. */
export const importItemsQuerySchema = z
  .object({
    status: z.literal('NEEDS_REVIEW'),
    cursor: z
      .string()
      .regex(/^\d{1,9}$/)
      .optional(),
    limit: z.coerce.number().int().min(1).max(50).default(IMPORT_ITEMS_PAGE_SIZE),
  })
  .strict();
export type ImportItemsQuery = z.infer<typeof importItemsQuerySchema>;

export const importItemsResponseSchema = z.object({
  items: z.array(importReviewItemSchema),
  nextCursor: z.string().nullable(),
});
export type ImportItemsResponse = z.infer<typeof importItemsResponseSchema>;

/** Path param `{itemId}`. */
export const importItemIdParamSchema = z.string().uuid();

export const resolveImportItemBodySchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('PICK'), workRef: z.string().min(1).max(100) }).strict(),
  z.object({ action: z.literal('MANUAL') }).strict(),
]);
export type ResolveImportItemBody = z.infer<typeof resolveImportItemBodySchema>;

export const resolveImportItemResponseSchema = z.object({
  outcome: z.enum(['ADDED', 'ALREADY_IN_LIBRARY']),
  job: importJobSchema,
});
export type ResolveImportItemResponse = z.infer<typeof resolveImportItemResponseSchema>;
