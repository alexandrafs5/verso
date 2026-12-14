import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, localToday } from './local-date.js';

describe('localToday', () => {
  // 03:00 UTC on 1 March: still February west of Greenwich, already 1 March to the east.
  const now = new Date('2026-03-01T03:00:00Z');

  it.each([
    ['UTC', '2026-03-01'],
    ['America/Hermosillo', '2026-02-28'],
    ['Asia/Tokyo', '2026-03-01'],
  ])('gives the date in %s', (timeZone, expected) => {
    expect(localToday(timeZone, now)).toBe(expected);
  });

  it('crosses the year east of Greenwich', () => {
    expect(localToday('Pacific/Kiritimati', new Date('2026-12-31T20:00:00Z'))).toBe('2027-01-01');
  });

  it('pads the month and the day', () => {
    expect(localToday('UTC', new Date('2026-01-05T12:00:00Z'))).toBe('2026-01-05');
  });
});

describe('addDays', () => {
  it.each([
    ['2026-12-31', 1, '2027-01-01'],
    ['2026-03-01', -1, '2026-02-28'],
    ['2028-02-28', 1, '2028-02-29'],
    ['2028-02-29', 1, '2028-03-01'],
    ['2026-03-08', 0, '2026-03-08'],
    ['2026-01-31', 30, '2026-03-02'],
  ])('%s plus %i is %s', (date, days, expected) => {
    expect(addDays(date, days)).toBe(expected);
  });
});

describe('daysBetween', () => {
  it.each([
    ['2026-12-31', '2027-01-01', 1],
    ['2027-01-01', '2026-12-31', -1],
    ['2026-05-05', '2026-05-05', 0],
    ['2028-02-28', '2028-03-01', 2],
    ['2026-01-01', '2027-01-01', 365],
  ])('%s to %s is %i', (from, to, expected) => {
    expect(daysBetween(from, to)).toBe(expected);
  });
});
