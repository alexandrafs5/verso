import { z } from 'zod';
import { visibilitySchema } from './me';

export const ANNOTATION_TYPES = ['HIGHLIGHT', 'BOOKMARK'] as const;

/** An item's own visibility. `INHERIT` takes the value of the level above. */
export const INHERITABLE_VISIBILITIES = ['INHERIT', 'PUBLIC', 'PRIVATE'] as const;

export const annotationTypeSchema = z.enum(ANNOTATION_TYPES);
export const inheritableVisibilitySchema = z.enum(INHERITABLE_VISIBILITIES);

export type AnnotationType = z.infer<typeof annotationTypeSchema>;
export type InheritableVisibility = z.infer<typeof inheritableVisibilitySchema>;

export const ANNOTATION_TEXT_MAX = 5_000;
export const NOTE_BODY_MAX = 20_000;
export const ANNOTATION_PAGE_SIZE = 30;
export const ANNOTATION_PAGE_MAX = 60;

const textSchema = z.string().trim().min(1).max(ANNOTATION_TEXT_MAX);
const noteBodySchema = z.string().trim().min(1).max(NOTE_BODY_MAX);
const pageSchema = z.number().int().min(0);
const percentBpSchema = z.number().int().min(0).max(10_000);

/** Body of `POST /v1/library/{id}/annotations` (SPEC 32): a position as a page or basis points. */
export const createAnnotationBodySchema = z
  .object({
    type: annotationTypeSchema,
    text: textSchema.optional(),
    page: pageSchema.optional(),
    percentBp: percentBpSchema.optional(),
    visibility: inheritableVisibilitySchema.optional(),
  })
  .refine((body) => (body.page === undefined) !== (body.percentBp === undefined), {
    message: 'Send exactly one of page and percentBp',
  })
  .refine((body) => (body.type === 'HIGHLIGHT') === (body.text !== undefined), {
    message: 'A highlight needs text and a bookmark takes none',
    path: ['text'],
  });

/** Body of `PATCH /v1/annotations/{id}`. Whether `text` is allowed depends on the type: API. */
export const updateAnnotationBodySchema = z
  .object({
    text: textSchema.optional(),
    page: pageSchema.optional(),
    percentBp: percentBpSchema.optional(),
    visibility: inheritableVisibilitySchema.optional(),
  })
  .refine((body) => body.page === undefined || body.percentBp === undefined, {
    message: 'Send only one of page and percentBp',
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'Nothing to change',
  });

export const createNoteBodySchema = z.object({
  body: noteBodySchema,
  visibility: inheritableVisibilitySchema.optional(),
});

export const updateNoteBodySchema = z
  .object({
    body: noteBodySchema.optional(),
    visibility: inheritableVisibilitySchema.optional(),
  })
  .refine((body) => body.body !== undefined || body.visibility !== undefined, {
    message: 'Nothing to change',
  });

/** Query of `GET /v1/library/{id}/annotations`. */
export const annotationListQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(ANNOTATION_PAGE_MAX).default(ANNOTATION_PAGE_SIZE),
});

/** The `{id}` of `/v1/annotations/{id}` and of `/v1/notes/{id}`. */
export const annotationIdSchema = z.string().uuid();
export const noteIdSchema = z.string().uuid();

export const VISIBILITY_SOURCES = ['ITEM', 'ANNOTATION', 'BOOK', 'USER'] as const;

const resolvedVisibilitySchema = z.object({
  visibility: visibilitySchema,
  source: z.enum(VISIBILITY_SOURCES),
});

/** The stored value, what it resolves to, and what `INHERIT` would resolve to. */
const visibilityStateShape = {
  visibility: inheritableVisibilitySchema,
  effective: resolvedVisibilitySchema,
  inherited: resolvedVisibilitySchema,
};

export const noteSchema = z.object({
  id: z.string().uuid(),
  body: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  ...visibilityStateShape,
});

export const annotationSchema = z.object({
  id: z.string().uuid(),
  type: annotationTypeSchema,
  page: z.number().int().nullable(),
  percentBp: z.number().int().nullable(),
  text: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  notes: z.array(noteSchema),
  ...visibilityStateShape,
});

export const annotationListSchema = z.object({
  items: z.array(annotationSchema),
  nextCursor: z.string().nullable(),
});

export type CreateAnnotationBody = z.infer<typeof createAnnotationBodySchema>;
export type UpdateAnnotationBody = z.infer<typeof updateAnnotationBodySchema>;
export type CreateNoteBody = z.infer<typeof createNoteBodySchema>;
export type UpdateNoteBody = z.infer<typeof updateNoteBodySchema>;
export type AnnotationListQuery = z.infer<typeof annotationListQuerySchema>;
export type VisibilitySource = (typeof VISIBILITY_SOURCES)[number];
export type Note = z.infer<typeof noteSchema>;
export type Annotation = z.infer<typeof annotationSchema>;
export type AnnotationList = z.infer<typeof annotationListSchema>;
