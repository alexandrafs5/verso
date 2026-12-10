import { describe, expect, it } from 'vitest';
import { annotationTypeSchema, inheritableVisibilitySchema } from './annotations';

describe('annotation schemas', () => {
  it('accepts each annotation type and rejects any other string', () => {
    for (const type of ['HIGHLIGHT', 'BOOKMARK']) {
      expect(annotationTypeSchema.parse(type)).toBe(type);
    }
    expect(annotationTypeSchema.safeParse('NOTE').success).toBe(false);
  });

  it('accepts each inheritable visibility and rejects any other string', () => {
    for (const visibility of ['INHERIT', 'PUBLIC', 'PRIVATE']) {
      expect(inheritableVisibilitySchema.parse(visibility)).toBe(visibility);
    }
    expect(inheritableVisibilitySchema.safeParse('FRIENDS').success).toBe(false);
  });
});
