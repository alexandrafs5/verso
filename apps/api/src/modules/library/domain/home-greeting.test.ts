import { describe, expect, it } from 'vitest';
import { HomeGreeting } from './home-greeting.js';

const at = (iso: string) => new Date(iso);

describe('HomeGreeting.timeOfDay', () => {
  it('splits the day at 05:00, 12:00 and 18:00', () => {
    const zone = 'UTC';
    expect(HomeGreeting.timeOfDay(zone, at('2026-12-09T04:59:00Z'))).toBe('EVENING');
    expect(HomeGreeting.timeOfDay(zone, at('2026-12-09T05:00:00Z'))).toBe('MORNING');
    expect(HomeGreeting.timeOfDay(zone, at('2026-12-09T11:59:00Z'))).toBe('MORNING');
    expect(HomeGreeting.timeOfDay(zone, at('2026-12-09T12:00:00Z'))).toBe('AFTERNOON');
    expect(HomeGreeting.timeOfDay(zone, at('2026-12-09T17:59:00Z'))).toBe('AFTERNOON');
    expect(HomeGreeting.timeOfDay(zone, at('2026-12-09T18:00:00Z'))).toBe('EVENING');
  });

  it('reads the clock of the time zone, not of the server', () => {
    // 03:00 UTC is 21:00 the day before in Mexico City (UTC-6 in December).
    expect(HomeGreeting.timeOfDay('America/Mexico_City', at('2026-12-09T03:00:00Z'))).toBe(
      'EVENING',
    );
    // 03:00 UTC is 12:00 in Tokyo.
    expect(HomeGreeting.timeOfDay('Asia/Tokyo', at('2026-12-09T03:00:00Z'))).toBe('AFTERNOON');
  });

  it('reads midnight as 00, not 24', () => {
    expect(HomeGreeting.timeOfDay('UTC', at('2026-12-09T00:00:00Z'))).toBe('EVENING');
  });

  it('follows daylight saving time', () => {
    // 2026-07-01 11:30 UTC is 07:30 in New York (UTC-4).
    expect(HomeGreeting.timeOfDay('America/New_York', at('2026-07-01T11:30:00Z'))).toBe('MORNING');
    // 2026-12-01 11:30 UTC is 06:30 in New York (UTC-5).
    expect(HomeGreeting.timeOfDay('America/New_York', at('2026-12-01T11:30:00Z'))).toBe('MORNING');
  });
});

describe('HomeGreeting.line', () => {
  const book = { title: 'Pedro Páramo', currentPage: 260, pageCount: 300 };

  it('prefers a streak of 2 days or more', () => {
    expect(HomeGreeting.line({ streakCurrent: 2, reading: [book], loggedToday: false })).toEqual({
      kind: 'STREAK',
      days: 2,
    });
  });

  it('a streak of 1 day is no line by itself', () => {
    expect(HomeGreeting.line({ streakCurrent: 1, reading: [], loggedToday: true })).toBeNull();
  });

  it('then says how many pages are left', () => {
    expect(HomeGreeting.line({ streakCurrent: 0, reading: [book], loggedToday: false })).toEqual({
      kind: 'PAGES_LEFT',
      title: 'Pedro Páramo',
      pages: 40,
    });
  });

  it('takes the first book that has pages left, in the order given', () => {
    const noPages = { title: 'A', currentPage: null, pageCount: null };
    const done = { title: 'B', currentPage: 300, pageCount: 300 };
    expect(
      HomeGreeting.line({ streakCurrent: 0, reading: [noPages, done, book], loggedToday: true }),
    ).toEqual({ kind: 'PAGES_LEFT', title: 'Pedro Páramo', pages: 40 });
  });

  it('then nudges when nothing was logged today', () => {
    const pct = { title: 'A', currentPage: null, pageCount: null };
    expect(HomeGreeting.line({ streakCurrent: 0, reading: [pct], loggedToday: false })).toEqual({
      kind: 'NOT_LOGGED_TODAY',
    });
  });

  it('says nothing when a book was logged today and there are no pages to count', () => {
    const pct = { title: 'A', currentPage: null, pageCount: null };
    expect(HomeGreeting.line({ streakCurrent: 0, reading: [pct], loggedToday: true })).toBeNull();
  });

  it('says nothing without a book in Reading', () => {
    expect(HomeGreeting.line({ streakCurrent: 0, reading: [], loggedToday: false })).toBeNull();
  });
});
