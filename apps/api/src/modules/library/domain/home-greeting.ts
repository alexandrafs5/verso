import type { HomeLine, HomeTimeOfDay } from '@verso/shared';

/** The hour (0 to 23) it is right now in the given IANA time zone. */
function localHour(timeZone: string, now: Date): number {
  const hour = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    hourCycle: 'h23',
  })
    .formatToParts(now)
    .find((part) => part.type === 'hour')?.value;
  return Number(hour ?? 0);
}

export type ReadingBook = {
  title: string;
  currentPage: number | null;
  pageCount: number | null;
};

export type LineInput = {
  streakCurrent: number;
  /** Books being read, newest activity first. */
  reading: readonly ReadingBook[];
  loggedToday: boolean;
};

/**
 * What Home says to the reader (SPEC 29). Pure: no Nest or Prisma imports.
 */
export class HomeGreeting {
  /** MORNING 05:00 to 11:59, AFTERNOON 12:00 to 17:59, EVENING 18:00 to 04:59. */
  static timeOfDay(timeZone: string, now: Date = new Date()): HomeTimeOfDay {
    const hour = localHour(timeZone, now);
    if (hour >= 5 && hour < 12) return 'MORNING';
    if (hour >= 12 && hour < 18) return 'AFTERNOON';
    return 'EVENING';
  }

  /**
   * The second line of the greeting, as in the design reference: after a session today it is the
   * streak; otherwise it counts the pages left in the book closest to its end, then says nothing
   * was logged today.
   */
  static line({ streakCurrent, reading, loggedToday }: LineInput): HomeLine | null {
    if (loggedToday && streakCurrent >= 1) return { kind: 'STREAK', days: streakCurrent };

    let closest: { title: string; pages: number } | null = null;
    for (const book of reading) {
      if (book.pageCount === null || book.currentPage === null) continue;
      const pages = book.pageCount - book.currentPage;
      if (pages >= 1 && (closest === null || pages < closest.pages)) {
        closest = { title: book.title, pages };
      }
    }
    if (closest) return { kind: 'PAGES_LEFT', ...closest };

    return { kind: 'NOT_LOGGED_TODAY' };
  }
}
