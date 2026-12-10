import { z } from 'zod';
import { libraryProgressSchema } from './library';
import { workRefSchema } from './refs';
import { streakSchema } from './sessions';

export const HOME_READING_MAX = 20;
export const HOME_WANT_MAX = 12;
export const HOME_HIGHLIGHTS_MAX = 3;

export const homeTimeOfDaySchema = z.enum(['MORNING', 'AFTERNOON', 'EVENING']);

/** The second line under the greeting (SPEC 29). Words live in `packages/i18n`. */
export const homeLineSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('STREAK'), days: z.number().int().min(1) }),
  z.object({
    kind: z.literal('PAGES_LEFT'),
    title: z.string(),
    pages: z.number().int().min(1),
  }),
  z.object({ kind: z.literal('NOT_LOGGED_TODAY') }),
]);

export const homeReadingItemSchema = z.object({
  userBookId: z.string().uuid(),
  workRef: workRefSchema,
  title: z.string(),
  authors: z.array(z.string()),
  coverUrl: z.string().nullable(),
  progress: libraryProgressSchema.nullable(),
  rating: z.number().int().min(0).max(100).nullable(),
  /** Finished readings. */
  readCount: z.number().int().min(0),
  /** The open reading has number 2 or more. */
  isReread: z.boolean(),
});

export const homeWantItemSchema = z.object({
  userBookId: z.string().uuid(),
  workRef: workRefSchema,
  title: z.string(),
  authors: z.array(z.string()),
  coverUrl: z.string().nullable(),
});

/** One of the latest highlights, with the book it belongs to (SPEC 35). */
export const homeHighlightSchema = z.object({
  id: z.string().uuid(),
  userBookId: z.string().uuid(),
  title: z.string(),
  text: z.string(),
  page: z.number().int().min(0).nullable(),
  percentBp: z.number().int().min(0).max(10000).nullable(),
});

const countSchema = z.number().int().min(0);

/** `GET /v1/home`: everything the Home screen needs in one call. */
export const homeResponseSchema = z.object({
  displayName: z.string(),
  timeOfDay: homeTimeOfDaySchema,
  line: homeLineSchema.nullable(),
  /** Books in the library, archived excluded. */
  libraryTotal: countSchema,
  reading: z.array(homeReadingItemSchema).max(HOME_READING_MAX),
  streak: streakSchema,
  goal: z.object({
    year: z.number().int(),
    target: z.number().int().min(1).nullable(),
    finished: countSchema,
  }),
  month: z.object({
    pagesRead: countSchema,
    booksFinished: countSchema,
    avgPagesPerDay: countSchema,
  }),
  highlights: z.array(homeHighlightSchema).max(HOME_HIGHLIGHTS_MAX),
  wantToRead: z.object({
    items: z.array(homeWantItemSchema).max(HOME_WANT_MAX),
    total: countSchema,
  }),
});

export type HomeTimeOfDay = z.infer<typeof homeTimeOfDaySchema>;
export type HomeLine = z.infer<typeof homeLineSchema>;
export type HomeReadingItem = z.infer<typeof homeReadingItemSchema>;
export type HomeWantItem = z.infer<typeof homeWantItemSchema>;
export type HomeHighlight = z.infer<typeof homeHighlightSchema>;
export type HomeResponse = z.infer<typeof homeResponseSchema>;
