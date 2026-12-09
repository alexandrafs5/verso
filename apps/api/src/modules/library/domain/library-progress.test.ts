import { describe, expect, it } from 'vitest';
import { libraryProgress, type ProgressInput } from './library-progress.js';

const input: ProgressInput = {
  status: 'READING',
  reading: { percentBp: 5000, currentPage: 150 },
  pageCount: 300,
  bookStyle: null,
  userStyle: 'PAGES',
};

const unit = (change: Partial<ProgressInput>) => libraryProgress({ ...input, ...change })?.unit;

describe('libraryProgress', () => {
  it('returns the open reading in pages', () => {
    expect(libraryProgress(input)).toEqual({
      percentBp: 5000,
      unit: 'PAGES',
      currentPage: 150,
      pageCount: 300,
    });
  });

  it.each(['READ', 'WANT_TO_READ', 'ABANDONED'] as const)('is null for %s', (status) => {
    expect(libraryProgress({ ...input, status })).toBeNull();
  });

  it('is null without an open reading', () => {
    expect(libraryProgress({ ...input, reading: null })).toBeNull();
  });

  it('prefers the style of the book over the style of the user', () => {
    expect(unit({ bookStyle: 'PERCENT' })).toBe('PERCENT');
    expect(unit({ bookStyle: 'PAGES', userStyle: 'PERCENT' })).toBe('PAGES');
    expect(unit({ userStyle: 'PERCENT' })).toBe('PERCENT');
  });

  it('falls back to percent without a current page or a page count', () => {
    expect(unit({ reading: { percentBp: 0, currentPage: null } })).toBe('PERCENT');
    expect(unit({ pageCount: null })).toBe('PERCENT');
    expect(unit({ pageCount: 0 })).toBe('PERCENT');
  });
});
