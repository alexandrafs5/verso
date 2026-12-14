import { describe, expect, it } from 'vitest';
import {
  ANNOTATION_TEXT_MAX,
  annotationTypeSchema,
  createAnnotationBodySchema,
  createNoteBodySchema,
  inheritableVisibilitySchema,
  NOTE_BODY_MAX,
  updateAnnotationBodySchema,
  updateNoteBodySchema,
} from './annotations';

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

describe('annotation bodies', () => {
  const highlight = { type: 'HIGHLIGHT', text: ' A line. ', page: 3 };

  it('trims text and takes exactly one position', () => {
    expect(createAnnotationBodySchema.parse(highlight).text).toBe('A line.');
    for (const bad of [
      { ...highlight, percentBp: 100 },
      { type: 'HIGHLIGHT', text: 'x' },
      { ...highlight, page: -1 },
    ]) {
      expect(createAnnotationBodySchema.safeParse(bad).success).toBe(false);
    }
  });

  it('needs text on a highlight and refuses it on a bookmark', () => {
    for (const bad of [
      { type: 'HIGHLIGHT', page: 1 },
      { type: 'HIGHLIGHT', page: 1, text: '   ' },
      { type: 'BOOKMARK', page: 1, text: 'x' },
    ]) {
      expect(createAnnotationBodySchema.safeParse(bad).success).toBe(false);
    }
    expect(createAnnotationBodySchema.safeParse({ type: 'BOOKMARK', page: 1 }).success).toBe(true);
  });

  it('limits highlight and note length', () => {
    const text = (length: number) => ({ ...highlight, text: 'a'.repeat(length) });
    expect(createAnnotationBodySchema.safeParse(text(ANNOTATION_TEXT_MAX)).success).toBe(true);
    expect(createAnnotationBodySchema.safeParse(text(ANNOTATION_TEXT_MAX + 1)).success).toBe(false);
    expect(createNoteBodySchema.safeParse({ body: 'a'.repeat(NOTE_BODY_MAX) }).success).toBe(true);
    expect(createNoteBodySchema.safeParse({ body: 'a'.repeat(NOTE_BODY_MAX + 1) }).success).toBe(
      false,
    );
    expect(createNoteBodySchema.parse({ body: ' a\n\nb ' }).body).toBe('a\n\nb');
  });

  it('refuses an empty change', () => {
    expect(updateAnnotationBodySchema.safeParse({}).success).toBe(false);
    expect(updateNoteBodySchema.safeParse({}).success).toBe(false);
    expect(updateAnnotationBodySchema.safeParse({ page: 1, percentBp: 1 }).success).toBe(false);
  });
});
