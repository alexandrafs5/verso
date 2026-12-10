import { annotationSchema } from '@verso/shared';
import { describe, expect, it } from 'vitest';
import { VisibilityResolver } from '../../social/index.js';
import { type AnnotationRecord, toAnnotation } from './annotation-view.js';

const at = new Date('2026-05-01T10:00:00.000Z');
const record: AnnotationRecord = {
  id: '0198b0a0-0000-7000-8000-000000000001',
  type: 'HIGHLIGHT',
  page: 12,
  percentBp: 400,
  text: 'A line.',
  visibility: 'PUBLIC',
  createdAt: at,
  updatedAt: at,
  notes: [
    {
      id: '0198b0a0-0000-7000-8000-000000000002',
      body: 'A thought.',
      visibility: 'INHERIT',
      createdAt: at,
      updatedAt: at,
    },
  ],
};

const resolver = new VisibilityResolver();

describe('toAnnotation', () => {
  it('resolves the item and what it would inherit', () => {
    const view = toAnnotation(record, { book: 'PRIVATE', userDefault: 'PUBLIC' }, resolver);
    expect(annotationSchema.parse(view)).toEqual(view);
    expect(view.effective).toEqual({ visibility: 'PUBLIC', source: 'ITEM' });
    expect(view.inherited).toEqual({ visibility: 'PRIVATE', source: 'BOOK' });
  });

  it('makes a note inherit from its annotation first', () => {
    const view = toAnnotation(record, { book: 'PRIVATE', userDefault: 'PRIVATE' }, resolver);
    expect(view.notes[0]?.effective).toEqual({ visibility: 'PUBLIC', source: 'ANNOTATION' });
  });

  it('falls back to the account when nothing above is set', () => {
    const view = toAnnotation(
      { ...record, visibility: 'INHERIT' },
      { book: 'INHERIT', userDefault: 'PRIVATE' },
      resolver,
    );
    expect(view.effective).toEqual({ visibility: 'PRIVATE', source: 'USER' });
    expect(view.notes[0]?.inherited).toEqual({ visibility: 'PRIVATE', source: 'USER' });
  });
});
