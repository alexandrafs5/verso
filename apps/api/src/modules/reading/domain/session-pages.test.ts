import { describe, expect, it } from 'vitest';
import { sessionPages } from './session-pages.js';

const percentOnly = { pagesRead: null, fromPercentBp: 0, toPercentBp: 5000 };

describe('sessionPages', () => {
  it('uses the stored count, even when it is 0', () => {
    expect(sessionPages({ ...percentOnly, pagesRead: 12 }, 300)).toBe(12);
    expect(sessionPages({ ...percentOnly, pagesRead: 0 }, 300)).toBe(0);
  });

  it('converts a percent-only session on the edition page count', () => {
    expect(sessionPages(percentOnly, 300)).toBe(150);
    // Each end is rounded on its own, half up.
    expect(sessionPages({ pagesRead: null, fromPercentBp: 2500, toPercentBp: 7500 }, 10)).toBe(5);
  });

  it('adds nothing without a page count or when progress went back', () => {
    expect(sessionPages(percentOnly, null)).toBe(0);
    expect(sessionPages({ pagesRead: null, fromPercentBp: 5000, toPercentBp: 1000 }, 300)).toBe(0);
  });
});
