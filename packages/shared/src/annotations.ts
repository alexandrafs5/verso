import { z } from 'zod';

export const ANNOTATION_TYPES = ['HIGHLIGHT', 'BOOKMARK'] as const;

/** An item's own visibility. `INHERIT` takes the value of the level above. */
export const INHERITABLE_VISIBILITIES = ['INHERIT', 'PUBLIC', 'PRIVATE'] as const;

export const annotationTypeSchema = z.enum(ANNOTATION_TYPES);
export const inheritableVisibilitySchema = z.enum(INHERITABLE_VISIBILITIES);

export type AnnotationType = z.infer<typeof annotationTypeSchema>;
export type InheritableVisibility = z.infer<typeof inheritableVisibilitySchema>;
