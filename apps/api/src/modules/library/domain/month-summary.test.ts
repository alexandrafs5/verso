import { describe, expect, it } from 'vitest';
import { avgPagesPerDay } from './month-summary.js';

describe('avgPagesPerDay', () => {
  it('divides by the day of the month, rounded', () => {
    expect(avgPagesPerDay(300, 10)).toBe(30);
    expect(avgPagesPerDay(100, 3)).toBe(33);
    expect(avgPagesPerDay(101, 3)).toBe(34);
  });

  it('works on day 1 and day 31', () => {
    expect(avgPagesPerDay(25, 1)).toBe(25);
    expect(avgPagesPerDay(310, 31)).toBe(10);
  });

  it('is 0 with no pages', () => {
    expect(avgPagesPerDay(0, 12)).toBe(0);
  });
});
