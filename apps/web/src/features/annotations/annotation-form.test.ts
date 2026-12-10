import { describe, expect, it } from 'vitest';
import {
  annotationFormSchema,
  currentPosition,
  savedPosition,
  toPosition,
} from './annotation-form';

const progress = { percentBp: 5000, currentPage: 150, style: 'PAGES' } as const;

describe('annotation form', () => {
  it('starts on the current progress, in the unit of the book', () => {
    expect(currentPosition(300, progress)).toEqual({ unit: 'PAGES', value: '150' });
    expect(currentPosition(null, progress)).toEqual({ unit: 'PERCENT', value: '50' });
    expect(currentPosition(300, { ...progress, style: 'PERCENT' })).toEqual({
      unit: 'PERCENT',
      value: '50',
    });
    expect(currentPosition(300, null)).toEqual({ unit: 'PAGES', value: '' });
    expect(currentPosition(300, null, 'PERCENT')).toEqual({ unit: 'PERCENT', value: '' });
  });

  it('edits a saved item in pages when it has one', () => {
    expect(savedPosition(300, { page: 80, percentBp: 2667 })).toEqual({
      unit: 'PAGES',
      value: '80',
    });
    expect(savedPosition(null, { page: null, percentBp: 2667 })).toEqual({
      unit: 'PERCENT',
      value: '27',
    });
  });

  it('keeps the position inside the book and asks for the text of a highlight', () => {
    const schema = annotationFormSchema({ unit: 'PAGES', pageCount: 300 }, true);
    const errors = (values: { text: string; value: string }) =>
      schema.safeParse(values).error?.issues.map((issue) => issue.message) ?? [];
    expect(errors({ text: ' ', value: '301' })).toEqual(['textRequired', 'valueTooHigh']);
    expect(errors({ text: 'x', value: '' })).toContain('valueRequired');
    expect(errors({ text: 'x', value: '300' })).toEqual([]);
    expect(
      annotationFormSchema({ unit: 'PERCENT', pageCount: null }, false).safeParse({
        text: '',
        value: '101',
      }).success,
    ).toBe(false);
  });

  it('sends a page or basis points', () => {
    expect(toPosition('PAGES', '12')).toEqual({ page: 12 });
    expect(toPosition('PERCENT', '12')).toEqual({ percentBp: 1200 });
  });
});
