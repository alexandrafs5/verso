import { z } from 'zod';
import { annotationTypeSchema, inheritableVisibilitySchema } from './annotations';
import { bookStatusSchema, tagColorSchema } from './library';
import { visibilitySchema } from './me';
import { readingStateSchema } from './readings';

export const EXPORT_FORMATS = ['csv', 'json'] as const;
export const exportFormatSchema = z.enum(EXPORT_FORMATS);
export type ExportFormat = z.infer<typeof exportFormatSchema>;

/** Query of `GET /v1/me/export` (SPEC 57). */
export const exportQuerySchema = z.object({ format: exportFormatSchema }).strict();
export type ExportQuery = z.infer<typeof exportQuerySchema>;

const exportSessionSchema = z.object({
  localDate: z.string(),
  fromPage: z.number().int().nullable(),
  toPage: z.number().int().nullable(),
  fromPercentBp: z.number().int(),
  toPercentBp: z.number().int(),
  pagesRead: z.number().int().nullable(),
});

const exportReadingSchema = z.object({
  number: z.number().int(),
  state: readingStateSchema,
  startedOn: z.string().nullable(),
  finishedOn: z.string().nullable(),
  currentPage: z.number().int().nullable(),
  percentBp: z.number().int(),
  sessions: z.array(exportSessionSchema),
});

const exportAnnotationSchema = z.object({
  type: annotationTypeSchema,
  page: z.number().int().nullable(),
  percentBp: z.number().int().nullable(),
  text: z.string().nullable(),
  visibility: inheritableVisibilitySchema,
  createdAt: z.string(),
  notes: z.array(
    z.object({
      body: z.string(),
      visibility: inheritableVisibilitySchema,
      createdAt: z.string(),
    }),
  ),
});

const exportReviewSchema = z.object({
  body: z.string(),
  visibility: visibilitySchema,
  containsSpoilers: z.boolean().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const exportBookSchema = z.object({
  title: z.string(),
  subtitle: z.string().nullable(),
  authors: z.array(z.string()),
  firstPublishYear: z.number().int().nullable(),
  edition: z.object({
    isbn10: z.string().nullable(),
    isbn13: z.string().nullable(),
    publisher: z.string().nullable(),
    publishYear: z.number().int().nullable(),
    language: z.string().nullable(),
    pageCount: z.number().int().nullable(),
  }),
  status: bookStatusSchema,
  rating: z.number().int().min(0).max(100).nullable(),
  addedAt: z.string(),
  archivedAt: z.string().nullable(),
  hiddenFromProfile: z.boolean(),
  annotationVisibility: inheritableVisibilitySchema,
  tags: z.array(z.string()),
  review: exportReviewSchema.nullable(),
  readings: z.array(exportReadingSchema),
  annotations: z.array(exportAnnotationSchema),
});
export type ExportBook = z.infer<typeof exportBookSchema>;

/** The JSON file of `GET /v1/me/export?format=json`. It holds no internal ids. */
export const libraryExportSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string(),
  books: z.array(exportBookSchema),
  tags: z.array(z.object({ name: z.string(), color: tagColorSchema })),
  goals: z.array(z.object({ year: z.number().int(), targetBooks: z.number().int() })),
  favorites: z.array(z.object({ position: z.number().int(), title: z.string() })),
});
export type LibraryExport = z.infer<typeof libraryExportSchema>;
