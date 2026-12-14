# SPEC 25 — Progress value object and StreakCalculator (M5.1)

> **Status:** Implemented
> **Depends on:** SPEC 19, SPEC 21
> **Date:** 2026-12-08
> **Objective:** Add the pure domain classes `Progress` and `StreakCalculator`, with full unit tests, so M5.2 and M5.5 can build sessions, streaks and edition conversion on them.

## Why this spec exists

M5.2 (sessions endpoints, edition change) and M5.5 (Home streak) both need rules that are easy to get wrong: page and percent conversion, and streaks across time zones and year ends. This spec fixes those rules first, in code with no Nest or Prisma imports, so the later tasks only wire them in.

## Scope

**In:**

- `apps/api/src/modules/reading/domain/progress.ts` with the `Progress` value object.
- `apps/api/src/modules/reading/domain/streak-calculator.ts` with `StreakCalculator`.
- Pure date helpers `addDays` and `daysBetween` in `apps/api/src/modules/reading/domain/local-date.ts`.
- Unit tests for all three.
- Tick M5.1 in `ROADMAP.md`.

**Out of scope (for future specs):**

- `ReadingSession` table, session endpoints, `suggestFinish` and the edition change wiring (M5.2). `convertTo` is only the rule, not the call site.
- `GET /v1/me/streak` and the Home streak block (M5.5).
- Replacing `libraryProgress` in `library/domain/library-progress.ts`. It stays as is.
- Any UI, endpoint or migration.
- New Playwright e2e (see Decisions).

## Data model

No migration and no shared schema change. This spec introduces only in-memory types.

```ts
// progress.ts
export class Progress {
  readonly percentBp: number;           // integer, 0..10000
  readonly page: number | null;         // null when there is no page count
  readonly pageCount: number | null;    // null or > 0
  static fromPage(page: number, pageCount: number): Progress;
  static fromPercent(percentBp: number, pageCount?: number | null): Progress;
  toPercent(): number;                  // percentBp
  convertTo(pageCount: number | null): Progress;
  pagesSince(previous: Progress): number | null;
}

// streak-calculator.ts
export type StreakDay = { date: LocalDate; read: boolean };
export type StreakResult = { current: number; longest: number; last7: StreakDay[] };
export class StreakCalculator {
  static calculate(sessionDates: Iterable<LocalDate>, today: LocalDate): StreakResult;
}
```

### Progress rules

- `fromPage(page, pageCount)`: `pageCount` must be an integer > 0, `page` an integer in 0..`pageCount`. Else throw `RangeError`. `percentBp = round(page / pageCount * 10000)`.
- `fromPercent(bp, pageCount?)`: `bp` an integer in 0..10000, else `RangeError`. With a `pageCount`, `page = round(bp / 10000 * pageCount)`. Without it, `page` is `null`.
- `convertTo(newPageCount)`: keeps `percentBp`, recomputes `page` with the new count. `null` gives a percent-only value. So 150/300 becomes 200/400.
- `pagesSince(previous)`: if both values have a page, `max(0, this.page - previous.page)`. Else `null`. It never invents a page count and never returns a negative number.
- Instances are immutable.

### StreakCalculator rules

- Input dates are distinct or repeated `YYYY-MM-DD` strings (duplicates are ignored). `today` is the user's local date, from `localToday`.
- `current`: count of consecutive days ending today. If today has no session, count ending yesterday (today does not break the streak yet). If neither today nor yesterday has a session, `0`. No grace days.
- `longest`: longest run of consecutive dates in the input. Never less than `current`.
- `last7`: seven entries, oldest first, the last one is `today`. `read` is true when the date has a session.
- Dates after `today` are ignored (a time zone change must not inflate the streak).
- Month ends, year ends and leap days count as consecutive (`2028-02-28`, `2028-02-29`, `2028-03-01`).

## Implementation plan

1. Add `addDays(date, n)` and `daysBetween(from, to)` to `local-date.ts`, using UTC math on the parsed date (no `Intl`, no DST issue). Add their tests to `local-date.test.ts`.
2. Add `progress.ts` and `progress.test.ts`: the constructors, `toPercent`, `convertTo`, `pagesSince`, validation errors and rounding edges.
3. Add `streak-calculator.ts` and `streak-calculator.test.ts`: current, longest, `last7`, time-zone cases (through `localToday`) and year, month and leap edges.
4. Tick M5.1 in `ROADMAP.md`.

## Acceptance criteria

- [x] `Progress.fromPage(150, 300)` gives `percentBp` 5000, and `.convertTo(400)` gives page 200 with `percentBp` 5000.
- [x] `Progress.fromPage(1, 3)` gives `percentBp` 3333 and `fromPercent(3333, 3)` gives page 1.
- [x] `fromPage(301, 300)`, `fromPage(-1, 300)`, `fromPage(5, 0)`, `fromPercent(10001)` and `fromPercent(1.5)` throw `RangeError`.
- [x] `fromPercent(2500)` has `page` null; `convertTo(null)` drops the page and keeps `percentBp`.
- [x] `pagesSince` returns the page difference, `null` when either side has no page, and `0` when progress went backward.
- [x] `StreakCalculator` returns `current` 0 and `last7` all false for no sessions.
- [x] A session today and yesterday gives `current` 2; sessions yesterday and the day before, none today, gives `current` 2.
- [x] A session two days ago and none yesterday or today gives `current` 0.
- [x] Duplicate dates count once; dates after `today` are ignored.
- [x] `longest` finds a past run longer than `current`, and `longest >= current` always.
- [x] `last7` has 7 entries, oldest first, ends on `today`, and marks the right days read.
- [x] Streaks count across `2026-12-31` to `2027-01-01` and across `2028-02-29`.
- [x] A user at `America/Hermosillo` and one at `Asia/Tokyo` with the same instant get different `today` and so different streaks (using `localToday`).
- [x] The new domain files import nothing from Nest, Prisma or `@verso/shared`.
- [x] `pnpm lint && pnpm typecheck && pnpm test` pass. `pnpm test:e2e` still passes.

### UI states

N/A. This spec touches no screen or component.

## Decisions

- **Yes:** `convertTo` keeps the percent and recomputes the page. It matches the ARCHITECTURE example (150/300 to 200/400). The reader's place in the book is what carries over.
- **No:** keep the page and recompute the percent. It breaks the documented example.
- **Yes:** `pagesSince` returns `null` without pages and clamps backward moves to 0. Domain never invents a page count and never throws on a corrected typo.
- **No:** throw on backward progress, or allow negative values. The first punishes corrections, the second distorts stats.
- **Yes:** `StreakResult.last7` is `{ date, read }[]`. The Home UI (M5.5) needs the dates for labels.
- **Yes:** date math with UTC `Date` on `YYYY-MM-DD`, not `Intl`. Calendar arithmetic has no DST issue this way. `Intl` stays only in `localToday`.
- **Yes:** `StreakCalculator.calculate` is a static pure function, like `ReadingLifecycle.add`.
- **Yes:** no new Playwright e2e. The task has no endpoint or screen, so there is no browser behavior to test. The full `pnpm test:e2e` still runs as a regression check. The first e2e for sessions comes with M5.2 and M5.3. (Closed decision from the user.)
- **No:** touching `libraryProgress`. It works on stored `Reading` data and is outside this task.

## What is **not** in this spec

- Sessions table, endpoints, `suggestFinish`, edition-change wiring.
- `GET /v1/me/streak` and the Home streak block.
- Any UI or e2e test.
- Streak grace days (DESIGN: never).
