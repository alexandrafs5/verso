import { z } from 'zod';
import { bookStatusSchema } from './library';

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
  z.object({ kind: z.literal('TAG') }).strict(),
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
  shelves: z.array(detectedShelfSchema.extend({ target: shelfTargetSchema })),
});
export type ImportJobDto = z.infer<typeof importJobSchema>;
