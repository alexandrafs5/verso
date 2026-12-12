import { z } from 'zod';
import { inheritableVisibilitySchema } from './annotations';
import { progressStyleSchema } from './me';
import { authorRefSchema, editionRefSchema, workRefSchema } from './refs';

export const BOOK_STATUSES = ['READING', 'READ', 'WANT_TO_READ', 'ABANDONED'] as const;

export const TAG_COLORS = [
  'WINE',
  'TOBACCO',
  'BRASS',
  'FOREST',
  'NAVY',
  'OXBLOOD',
  'SLATE',
  'SAND',
] as const;

export const bookStatusSchema = z.enum(BOOK_STATUSES);
export const tagColorSchema = z.enum(TAG_COLORS);

/** What catalog responses say about a book in the viewer's library. */
export const libraryStatusSchema = z.object({
  userBookId: z.string().uuid(),
  status: bookStatusSchema,
  /** FINISHED readings. */
  readCount: z.number().int().min(0),
  /** The saved edition. */
  editionRef: editionRefSchema,
});

/** A real calendar date, year 0001 or later (Postgres has no year 0). */
export const readingDateSchema = z.iso.date().refine((v) => !v.startsWith('0000'), {
  message: 'Invalid date',
});

/** Body of `POST /v1/library`. "Not after today" depends on the user's time zone: API only. */
export const addToLibraryBodySchema = z
  .object({
    workRef: workRefSchema,
    editionRef: editionRefSchema.optional(),
    status: bookStatusSchema,
    startedOn: readingDateSchema.optional(),
    finishedOn: readingDateSchema.optional(),
  })
  .superRefine((body, ctx) => {
    if (body.status !== 'READ') {
      for (const field of ['startedOn', 'finishedOn'] as const) {
        if (body[field] !== undefined) {
          ctx.addIssue({
            code: 'custom',
            path: [field],
            message: 'Dates are only valid with status READ',
          });
        }
      }
      return;
    }
    // YYYY-MM-DD strings sort like dates.
    if (body.startedOn && body.finishedOn && body.startedOn > body.finishedOn) {
      ctx.addIssue({
        code: 'custom',
        path: ['finishedOn'],
        message: 'finishedOn is before startedOn',
      });
    }
  });

/** The `{id}` of the `/v1/library/{id}` routes. */
export const userBookIdSchema = z.string().uuid();

/** Body of `PATCH /v1/library/{id}`: at least one field. Later tasks add the other ones. */
export const updateLibraryBodySchema = z
  .object({
    status: bookStatusSchema.optional(),
    /** Another edition of the same work. */
    editionRef: editionRefSchema.optional(),
    /** The pages/percent toggle of the Log progress modal, saved for this book (SPEC 27). */
    progressStyle: progressStyleSchema.optional(),
    /** 0-100; `null` clears it (SPEC 28). */
    rating: z.number().int().min(0).max(100).nullable().optional(),
    /** Hides the book from the profile (SPEC 33). */
    hiddenFromProfile: z.boolean().optional(),
    /** What the book's annotations inherit (SPEC 33). */
    annotationVisibility: inheritableVisibilitySchema.optional(),
  })
  .refine(
    (body) =>
      body.status !== undefined ||
      body.editionRef !== undefined ||
      body.progressStyle !== undefined ||
      body.rating !== undefined ||
      body.hiddenFromProfile !== undefined ||
      body.annotationVisibility !== undefined,
    { message: 'Nothing to change' },
  );

export const addToLibraryResponseSchema = libraryStatusSchema.extend({
  /** Always the local work id. */
  workRef: workRefSchema,
});

/** Sorts of `GET /v1/library`. Each one has a fixed direction (SPEC 22). */
export const LIBRARY_SORTS = [
  'added',
  'title',
  'author',
  'rating',
  'progress',
  'finished',
] as const;

export const LIBRARY_PAGE_SIZE = 24;
export const LIBRARY_PAGE_MAX = 60;
export const LIBRARY_TAG_FILTER_MAX = 50;

export const librarySortSchema = z.enum(LIBRARY_SORTS);

/** Query of `GET /v1/library`. Without `status` every status is listed. */
export const libraryQuerySchema = z.object({
  status: bookStatusSchema.optional(),
  /** Comma-separated tag ids. A book matches when it has any of them. */
  tags: z
    .string()
    .transform((value) => value.split(','))
    .pipe(z.array(z.string().uuid()).max(LIBRARY_TAG_FILTER_MAX))
    .optional(),
  sort: librarySortSchema.default('added'),
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(LIBRARY_PAGE_MAX).default(LIBRARY_PAGE_SIZE),
});

export const libraryTagSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  color: tagColorSchema,
});

/**
 * Where the open reading is. `unit` is already resolved: PAGES only when both pages are known.
 * `style` is the preference alone (the book's saved one, else the user's), for the modal (SPEC 27).
 */
export const libraryProgressSchema = z.object({
  percentBp: z.number().int().min(0).max(10000),
  unit: progressStyleSchema,
  style: progressStyleSchema,
  currentPage: z.number().int().min(0).nullable(),
  pageCount: z.number().int().min(0).nullable(),
});

export const libraryItemSchema = libraryStatusSchema.extend({
  /** Always the local work id. */
  workRef: workRefSchema,
  title: z.string(),
  /** Names, in author order. */
  authors: z.array(z.string()),
  coverUrl: z.string().nullable(),
  rating: z.number().int().min(0).max(100).nullable(),
  hiddenFromProfile: z.boolean(),
  addedAt: z.iso.datetime(),
  /** The latest date of a FINISHED reading. */
  finishedOn: z.iso.date().nullable(),
  /** Only for books being read. */
  progress: libraryProgressSchema.nullable(),
  tags: z.array(libraryTagSchema),
});

/** `GET /v1/library/{id}` (SPEC 28): one book of the user with its saved edition. */
export const libraryDetailSchema = libraryStatusSchema.extend({
  workRef: workRefSchema,
  title: z.string(),
  authors: z.array(z.object({ ref: authorRefSchema, name: z.string() })),
  rating: z.number().int().min(0).max(100).nullable(),
  hiddenFromProfile: z.boolean(),
  annotationVisibility: inheritableVisibilitySchema,
  /** The book has been started: highlights, bookmarks and notes can be added. */
  canAnnotate: z.boolean(),
  /** A read-through was finished or abandoned: a first rating or review can be added. */
  canReview: z.boolean(),
  edition: z.object({
    ref: editionRefSchema,
    language: z.string().nullable(),
    publisher: z.string().nullable(),
    year: z.number().int().nullable(),
    pageCount: z.number().int().min(0).nullable(),
    coverUrl: z.string().nullable(),
  }),
  /** Only while the book is being read, as in the list. */
  progress: libraryProgressSchema.nullable(),
  tags: z.array(libraryTagSchema),
});

const bookCountSchema = z.number().int().min(0);

/** Books per tab. They follow the tag filter and ignore the status filter. */
export const libraryCountsSchema = z.object({
  ALL: bookCountSchema,
  READING: bookCountSchema,
  READ: bookCountSchema,
  WANT_TO_READ: bookCountSchema,
  ABANDONED: bookCountSchema,
});

export const libraryResponseSchema = z.object({
  items: z.array(libraryItemSchema),
  nextCursor: z.string().nullable(),
  counts: libraryCountsSchema,
  /** Every book of the library, whatever the filters. */
  total: bookCountSchema,
  /** Every tag of the user, by name. */
  tags: z.array(libraryTagSchema),
});

/** Query of `GET /v1/library/archived` (SPEC 24). */
export const archivedQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(LIBRARY_PAGE_MAX).default(LIBRARY_PAGE_SIZE),
});

export const archivedItemSchema = z.object({
  userBookId: z.string().uuid(),
  /** Always the local work id. */
  workRef: workRefSchema,
  title: z.string(),
  /** Names, in author order. */
  authors: z.array(z.string()),
  coverUrl: z.string().nullable(),
  archivedAt: z.iso.datetime(),
});

export const archivedResponseSchema = z.object({
  items: z.array(archivedItemSchema),
  nextCursor: z.string().nullable(),
});

/** Query of `GET /v1/library/hidden` (SPEC 44): the same paging as the archived list. */
export const hiddenQuerySchema = archivedQuerySchema;

export const hiddenItemSchema = z.object({
  userBookId: z.string().uuid(),
  /** Always the local work id. */
  workRef: workRefSchema,
  title: z.string(),
  /** Names, in author order. */
  authors: z.array(z.string()),
  coverUrl: z.string().nullable(),
});

export const hiddenResponseSchema = z.object({
  items: z.array(hiddenItemSchema),
  nextCursor: z.string().nullable(),
});

export type HiddenQuery = z.infer<typeof hiddenQuerySchema>;
export type HiddenItem = z.infer<typeof hiddenItemSchema>;
export type HiddenResponse = z.infer<typeof hiddenResponseSchema>;
export type ArchivedQuery = z.infer<typeof archivedQuerySchema>;
export type ArchivedItem = z.infer<typeof archivedItemSchema>;
export type ArchivedResponse = z.infer<typeof archivedResponseSchema>;
export type BookStatus = z.infer<typeof bookStatusSchema>;
export type LibrarySort = z.infer<typeof librarySortSchema>;
export type LibraryQuery = z.infer<typeof libraryQuerySchema>;
export type LibraryTag = z.infer<typeof libraryTagSchema>;
export type LibraryProgress = z.infer<typeof libraryProgressSchema>;
export type LibraryDetail = z.infer<typeof libraryDetailSchema>;
export type LibraryItem = z.infer<typeof libraryItemSchema>;
export type LibraryCounts = z.infer<typeof libraryCountsSchema>;
export type LibraryResponse = z.infer<typeof libraryResponseSchema>;
export type TagColor = z.infer<typeof tagColorSchema>;
export type LibraryStatus = z.infer<typeof libraryStatusSchema>;
export type UpdateLibraryBody = z.infer<typeof updateLibraryBodySchema>;
export type AddToLibraryBody = z.infer<typeof addToLibraryBodySchema>;
export type AddToLibraryResponse = z.infer<typeof addToLibraryResponseSchema>;
