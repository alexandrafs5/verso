import { z } from 'zod';

export const STATS_TOP_GENRES = 8;
export const STATS_TOP_AUTHORS = 5;
export const STATS_AUTHOR_COVERS = 3;

/** A real calendar date, year 0001 or later (Postgres has no year 0). */
const localDateSchema = z.iso.date().refine((v) => !v.startsWith('0000'), {
  message: 'Invalid date',
});

/** `GET /v1/me/stats`: both ends (included) or neither, which means all time (SPEC 36). */
export const statsQuerySchema = z
  .object({ from: localDateSchema.optional(), to: localDateSchema.optional() })
  .refine((q) => (q.from === undefined) === (q.to === undefined), {
    message: 'from and to go together',
  })
  .refine((q) => q.from === undefined || q.to === undefined || q.from <= q.to, {
    message: 'from must not be after to',
  });

export const calendarQuerySchema = z.object({
  year: z.coerce.number().int().min(1900).max(9999),
});

const count = z.number().int().min(0);

const recordBook = {
  /** Null for an archived book: its page does not exist. */
  userBookId: z.string().uuid().nullable(),
  title: z.string(),
  coverUrl: z.string().nullable(),
};

export const statsResponseSchema = z.object({
  from: z.string().nullable(),
  to: z.string().nullable(),
  totals: z.object({
    booksFinished: count,
    pagesRead: count,
    daysRead: count,
    avgPagesPerDay: count.nullable(),
    longestStreak: count,
    /** Finished readings without a finish date, whatever the range. */
    unknownDateBooks: count,
  }),
  /** Only when the range is one calendar year. */
  goal: z
    .object({
      year: z.number().int(),
      target: z.number().int().min(1).nullable(),
      finished: count,
    })
    .nullable(),
  months: z.array(
    z.object({
      month: z.string().regex(/^\d{4}-\d{2}$/),
      pages: count,
      daysRead: count,
      avgPagesPerDay: count.nullable(),
    }),
  ),
  booksPerYear: z.array(z.object({ year: z.number().int(), books: count })),
  genres: z
    .array(z.object({ slug: z.string(), name: z.string(), books: count }))
    .max(STATS_TOP_GENRES),
  authors: z
    .array(
      z.object({
        ref: z.string().uuid(),
        name: z.string(),
        books: count,
        coverUrls: z.array(z.string()).max(STATS_AUTHOR_COVERS),
      }),
    )
    .max(STATS_TOP_AUTHORS),
  records: z.object({
    longestBook: z.object({ ...recordBook, pageCount: z.number().int().min(1) }).nullable(),
    fastestRead: z.object({ ...recordBook, pagesPerDay: count, days: count }).nullable(),
    highestRated: z.object({ ...recordBook, rating: z.number().int().min(0).max(100) }).nullable(),
  }),
});

export const calendarResponseSchema = z.object({
  year: z.number().int(),
  days: z.array(z.object({ date: z.string(), pages: count })),
});

export type StatsQuery = z.infer<typeof statsQuerySchema>;
export type CalendarQuery = z.infer<typeof calendarQuerySchema>;
export type StatsResponse = z.infer<typeof statsResponseSchema>;
export type StatsRecords = StatsResponse['records'];
export type CalendarResponse = z.infer<typeof calendarResponseSchema>;

/** `GET /v1/me/stats/books`: the period of the stats, and one genre or one author (SPEC 38). */
export const statsBooksQuerySchema = z
  .object({
    from: localDateSchema.optional(),
    to: localDateSchema.optional(),
    genre: z.string().min(1).max(60).optional(),
    author: z.string().uuid().optional(),
  })
  .refine((q) => (q.from === undefined) === (q.to === undefined), {
    message: 'from and to go together',
  })
  .refine((q) => q.from === undefined || q.to === undefined || q.from <= q.to, {
    message: 'from must not be after to',
  })
  .refine((q) => (q.genre === undefined) !== (q.author === undefined), {
    message: 'exactly one of genre and author',
  });

export const statsBooksResponseSchema = z.object({
  items: z.array(
    z.object({
      /** Null for an archived book: its page does not exist. */
      userBookId: z.string().uuid().nullable(),
      title: z.string(),
      authors: z.array(z.string()),
      coverUrl: z.string().nullable(),
      /** The latest finish inside the period. */
      finishedOn: z.string().nullable(),
      /** Finished readings inside the period. */
      reads: z.number().int().min(1),
    }),
  ),
});

export type StatsBooksQuery = z.infer<typeof statsBooksQuerySchema>;
export type StatsBooksResponse = z.infer<typeof statsBooksResponseSchema>;
export type StatsBook = StatsBooksResponse['items'][number];
