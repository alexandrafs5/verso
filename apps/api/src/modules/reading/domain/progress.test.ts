import { describe, expect, it } from 'vitest';
import { Progress } from './progress.js';

describe('Progress.fromPage', () => {
  it('computes basis points', () => {
    const progress = Progress.fromPage(150, 300);
    expect(progress.percentBp).toBe(5000);
    expect(progress.page).toBe(150);
    expect(progress.pageCount).toBe(300);
  });

  it('rounds to the nearest basis point', () => {
    expect(Progress.fromPage(1, 3).percentBp).toBe(3333);
    expect(Progress.fromPage(2, 3).percentBp).toBe(6667);
  });

  it('accepts the bounds', () => {
    expect(Progress.fromPage(0, 300).percentBp).toBe(0);
    expect(Progress.fromPage(300, 300).percentBp).toBe(10000);
  });

  it.each([
    [301, 300],
    [-1, 300],
    [5, 0],
    [5, -10],
    [1.5, 300],
    [5, 10.5],
    [Number.NaN, 300],
  ])('throws RangeError for page %s of %s', (page, pageCount) => {
    expect(() => Progress.fromPage(page, pageCount)).toThrow(RangeError);
  });
});

describe('Progress.fromPercent', () => {
  it('is percent-only without a page count', () => {
    const progress = Progress.fromPercent(2500);
    expect(progress.percentBp).toBe(2500);
    expect(progress.page).toBeNull();
    expect(progress.pageCount).toBeNull();
    expect(Progress.fromPercent(2500, null).page).toBeNull();
  });

  it('derives the page with a page count', () => {
    expect(Progress.fromPercent(3333, 3).page).toBe(1);
    expect(Progress.fromPercent(5000, 301).page).toBe(151);
    expect(Progress.fromPercent(10000, 300).page).toBe(300);
    expect(Progress.fromPercent(0, 300).page).toBe(0);
  });

  it.each([10001, -1, 1.5, Number.NaN])('throws RangeError for %s bp', (bp) => {
    expect(() => Progress.fromPercent(bp)).toThrow(RangeError);
  });

  it.each([0, -5, 2.5])('throws RangeError for page count %s', (pageCount) => {
    expect(() => Progress.fromPercent(5000, pageCount)).toThrow(RangeError);
  });
});

describe('toPercent', () => {
  it('returns the basis points', () => {
    expect(Progress.fromPage(1, 3).toPercent()).toBe(3333);
    expect(Progress.fromPercent(7000).toPercent()).toBe(7000);
  });
});

describe('convertTo', () => {
  it('keeps the percent and recomputes the page (150/300 to 200/400)', () => {
    const converted = Progress.fromPage(150, 300).convertTo(400);
    expect(converted.percentBp).toBe(5000);
    expect(converted.page).toBe(200);
    expect(converted.pageCount).toBe(400);
  });

  it('drops the page when the new edition has no page count', () => {
    const converted = Progress.fromPage(150, 300).convertTo(null);
    expect(converted.percentBp).toBe(5000);
    expect(converted.page).toBeNull();
    expect(converted.pageCount).toBeNull();
  });

  it('adds a page when a percent-only value gets a page count', () => {
    const converted = Progress.fromPercent(2500).convertTo(200);
    expect(converted.page).toBe(50);
  });

  it('does not change the original', () => {
    const original = Progress.fromPage(150, 300);
    original.convertTo(400);
    expect(original.page).toBe(150);
    expect(original.pageCount).toBe(300);
  });
});

describe('pagesSince', () => {
  it('is the page difference', () => {
    expect(Progress.fromPage(120, 300).pagesSince(Progress.fromPage(100, 300))).toBe(20);
  });

  it('is 0 when progress went backward', () => {
    expect(Progress.fromPage(90, 300).pagesSince(Progress.fromPage(100, 300))).toBe(0);
  });

  it('is 0 when nothing changed', () => {
    expect(Progress.fromPage(100, 300).pagesSince(Progress.fromPage(100, 300))).toBe(0);
  });

  it('is null when either side has no page', () => {
    expect(Progress.fromPercent(5000).pagesSince(Progress.fromPage(100, 300))).toBeNull();
    expect(Progress.fromPage(100, 300).pagesSince(Progress.fromPercent(2000))).toBeNull();
    expect(Progress.fromPercent(5000).pagesSince(Progress.fromPercent(2000))).toBeNull();
  });
});
