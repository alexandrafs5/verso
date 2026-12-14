# SPEC 36 — Stats queries and per-user cache (M7.1)

> **Status:** Implemented
> **Depends on:** SPEC 13, SPEC 19, SPEC 24, SPEC 26, SPEC 29, SPEC 30
> **Date:** 2026-12-10
> **Objective:** Serve the reader's stats and reading calendar from two cached endpoints.

## Scope

**In:**

- `GET /v1/me/stats?from=&to=` and `GET /v1/me/stats/calendar?year=`.
- A new API module `modules/stats` (controller, service, domain, repository).
- One page total rule for Stats and Home, including percent-only sessions.
- A per-user cache in `ExternalCache` (10 minutes), invalidated by an event on writes.
- Zod schemas in `packages/shared/src/stats.ts`.
- Unit, integration and Playwright tests.
- Docs: `ARCHITECTURE.md` (§6.1, §6.2, §7, §8), `docs/DESIGN.md` (S10 helper rule), `CLAUDE.md` (both read exceptions), `ROADMAP.md` tick.

**Out of scope (for future specs):**

- The Stats screen (M7.2) and the heatmap UI (M7.3). No web or i18n change.
- Wrapped (F2).
- Any new table or migration.

## Data model

No new tables. The feature reads `ReadingSession`, `Reading`, `UserBook`, `Work`, `Edition`, `Author`, `WorkAuthor`, `Genre`, `WorkGenre` and `YearlyGoal`.

`packages/shared/src/stats.ts`:

```ts
STATS_TOP_GENRES = 8
STATS_TOP_AUTHORS = 5
STATS_AUTHOR_COVERS = 3

statsQuerySchema    = { from?: date, to?: date }   // both or neither; from <= to
calendarQuerySchema = { year: int 1900..9999 }

statsRecordBook = { userBookId: uuid | null, title, coverUrl: string | null }

statsResponseSchema = {
  from: date | null, to: date | null,
  totals: {
    booksFinished: int, pagesRead: int, daysRead: int,
    avgPagesPerDay: int | null, longestStreak: int, unknownDateBooks: int,
  },
  goal: { year: int, target: int | null, finished: int } | null,
  months: [{ month: 'YYYY-MM', pages: int, daysRead: int, avgPagesPerDay: int | null }],
  booksPerYear: [{ year: int, books: int }],
  genres:  [{ slug, name, books: int }],
  authors: [{ ref, name, books: int, coverUrls: string[] }],
  records: {
    longestBook:  statsRecordBook & { pageCount: int } | null,
    fastestRead:  statsRecordBook & { pagesPerDay: int, days: int } | null,
    highestRated: statsRecordBook & { rating: int } | null,
  },
}

calendarResponseSchema = { year: int, days: [{ date, pages: int }] }
```

## Behavior

### Common

- Both endpoints need a session (401). They only read the session user's data. No rate limit bucket.
- Invalid query values return 400 `VALIDATION_ERROR`.
- No `from` and `to` means all time. Both ends are included.
- Archived books and books hidden from the profile count (precedent: SPEC 29).

### Pages of a session

1. The stored `pagesRead`, when it is not null.
2. Else, when the edition of the book now has a page count: `round(toPercentBp × pageCount / 10000) − round(fromPercentBp × pageCount / 10000)`, never below 0.
3. Else the session adds no pages. It still counts as a day read.

`GET /v1/home` uses the same rule for `month.pagesRead`, which replaces SPEC 29 (a null counted as 0). The library module passes the page counts to the reading module. Home keeps `avgPagesPerDay` over calendar days.

### Totals

- `booksFinished`: `FINISHED` readings with `finishedOn` in range. Rereads count. `booksPerYear`, `genres.books`, `authors.books` and `unknownDateBooks` count finished readings the same way. All time also counts readings without a finish date.
- `pagesRead`: pages of the sessions with `localDate` in range.
- `daysRead`: distinct session dates in range.
- `avgPagesPerDay`: `round(pagesRead / daysRead)`, or null when `daysRead` is 0.
- `longestStreak`: the longest run of consecutive session dates inside the range.
- `unknownDateBooks`: `FINISHED` readings without `finishedOn`, whatever the range.

### Goal

- `goal` is set only when the range is 1 January to 31 December of one year. `target` is null without a `YearlyGoal`. `finished` equals `booksFinished`.

### Charts

- `months`: one entry per month, oldest first, with zeros. The span is the range. All time, and ranges over 120 months, use the span from the first to the last session in range. `months` is empty when the range has no sessions, also for a dated range. Daily data for a month view comes from the calendar endpoint. This list feeds both the pages bars and the pace line.
- `booksPerYear`: all time only, else empty. One entry per year from the first to the last dated finished reading, with zeros.
- `genres`: top 8 genres of the finished readings in range. A book with two genres counts in both. Order: books descending, then name.
- `authors`: top 5 authors of the finished readings in range. Every listed author of a work counts. Order: books descending, then name. `coverUrls` holds up to 3 distinct covers, latest finish first. `ref` is the local author id.

### Records

All use the finished readings in range. Abandoned readings never count.

- `longestBook`: the highest edition page count. Books without a page count are skipped.
- `fastestRead`: the highest `pageCount / days`, where `days = finishedOn − startedOn + 1`. It needs both dates and a page count.
- `highestRated`: the highest `rating`. Unrated books are skipped.
- Ties: latest `finishedOn` first (null last), then title, then id.
- `userBookId` is null for an archived book, because its page answers 404.

### Calendar

- `days`: every session date of the year, oldest first, with its pages. A day with only percent logs and no page count has `pages: 0`.

### Cache and invalidation

- Keys: `stats:{userId}:{from|all}:{to|all}` and `stats:{userId}:calendar:{year}`. TTL 600 seconds.
- The cache fails open, as the catalog cache does. A payload that fails its schema is a miss.
- `ExternalCacheStore` gains `deleteByPrefix(prefix)`.
- After a successful commit, the writer emits `library.changed { userId }` and waits for the listener. The stats module deletes the keys with prefix `stats:{userId}:`.
- Writes that emit: add, status and lifecycle actions, edition and rating changes, archive, restore, permanent delete, session create, edit and delete, reading date edit, yearly goal save.
- A listener error is logged and does not fail the write. The TTL bounds the stale data.

## Implementation plan

1. Shared: `stats.ts` with unit tests.
2. Reading domain: pure `sessionPages` with unit tests. `ReadingRepository.pagesReadBetween` applies the rule. Home integration test for a percent-only session.
3. Stats domain with unit tests: period (month and year filling, goal year), totals ratios, record selection.
4. `StatsRepository` (`$queryRaw`, read only, always filtered by user id), `StatsService`, `StatsController`, `StatsModule` in `AppModule`. Integration tests on seeded rows.
5. Cache: `deleteByPrefix` in the Prisma and in-memory stores, with tests. `StatsService` reads and writes the cache.
6. Invalidation: add `@nestjs/event-emitter`, define the event, emit from the library services, add the listener. Integration tests: each write type refreshes the stats.
7. Docs: ARCHITECTURE §6.2, §7 (second read exception), §8; CLAUDE.md exception line; ROADMAP tick.
8. `e2e`: new `apps/e2e/tests/stats.spec.ts` through `page.request`; helpers in `support/library-api.ts`.

## Acceptance criteria

- [x] Both endpoints return 401 without a session.
- [x] Another user's books, sessions and goal never appear.
- [x] `from` without `to`, `from` after `to`, and a bad `year` return 400 `VALIDATION_ERROR`.
- [x] A user without data gets zeros, empty lists and null records.
- [x] Integration tests on seeded data check every field of both responses.
- [x] A finished reading without a date counts in all time, not in a year, and shows in `unknownDateBooks`.
- [x] Abandoned readings count in no book total, genre, author or record.
- [x] A percent-only session on a 300-page edition from 0 to 5000 adds 150 pages in Stats and in Home.
- [x] A second identical request is served from the cache.
- [x] After each write type listed above, the next request shows the new data.
- [x] `apps/e2e/tests/stats.spec.ts` passes: a logged session and a finished book show in the stats; an anonymous request gets 401; a second user sees none of the data.
- [x] `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` pass.

UI states: N/A, no screen changes.

## Decisions

- **Yes:** average pages per day divides by days with a session, as ARCHITECTURE §6.2 says. (User decision.)
- **Yes:** the longest streak is computed inside the selected period. (User decision.)
- **Yes:** one page total rule for Stats and Home. (User decision.)
- **Yes:** the calendar endpoint ships now. M7.3 is UI only. (User decision.)
- **Yes:** `StatsRepository` is a second read-only exception to module boundaries. (User decision.)
- **Yes:** all time counts reads without a finish date in totals, genres, authors and records. DESIGN S10 now says so. (User decision.)
- **Yes:** genre and author counts count finished reads, rereads included. (User decision.)
- **Yes:** the reading module gets page counts from the library module, not from the edition table. (User decision.)
- **Yes:** invalidation by event, as CLAUDE.md asks for side effects across modules. New dependency `@nestjs/event-emitter`: the official NestJS event bus named in ARCHITECTURE §7.
- **Yes:** one payload for the whole screen, so a cold start stays one request.
- **Yes:** `forbidden` has no case here. Both routes are `/me` routes, so the tests check data isolation.
- **No:** precomputed tables. ARCHITECTURE §6.2 excludes them.

## Risks

| Risk | Mitigation |
| --- | --- |
| A new write path forgets to emit the event | One integration test per write type; the TTL bounds the stale data to 10 minutes |
| A read that runs during a write caches old data | Accepted: 10 minutes at most, about 5 users |
| Pages rounded differently from `Progress` | The conversion runs in TypeScript through `Progress`, not in SQL |

## What is **not** in this spec

- The Stats screen and charts (M7.2).
- The heatmap UI (M7.3).
- Wrapped (F2).
- New tables or migrations.
