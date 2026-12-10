import { describe, expect, it } from 'vitest';
import { bookPermissions } from './book-permissions.js';

describe('bookPermissions', () => {
  it.each([
    ['a book never started', [], false, false],
    ['a first read', ['IN_PROGRESS'], true, false],
    ['a finished book', ['FINISHED'], true, true],
    ['an abandoned book', ['ABANDONED'], true, true],
    ['a reread', ['FINISHED', 'IN_PROGRESS'], true, true],
    ['a start over', ['ABANDONED', 'IN_PROGRESS'], true, true],
  ] as const)('answers for %s', (_, states, canAnnotate, canReview) => {
    expect(bookPermissions(states.map((state) => ({ state })))).toEqual({
      canAnnotate,
      canReview,
    });
  });
});
