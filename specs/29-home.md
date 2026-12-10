# SPEC 29 — Home: aggregate endpoint and S1 screen (M5.5)

> **Status:** Implemented
> **Depends on:** SPEC 11, SPEC 19, SPEC 22, SPEC 25, SPEC 26, SPEC 27, SPEC 28
> **Date:** 2026-12-09
> **Objective:** Add `GET /v1/home` and replace the Home placeholder with the S1 screen: changing greeting, Currently reading carousel with "Log progress", 7-day streak, yearly goal, this month and a Want to read row, plus the empty state for a new user.

## Why this spec exists

Home is where a reader lands every day, and it is the entry point SPEC 27 and SPEC 28 left open ("Home entry point of the modal", "streak display"). ARCHITECTURE §1 asks for one aggregated call so a cold start of the free-tier API costs one slow request, not six. This spec builds that call and the screen on top of it.

## Scope

**In:**

- `GET /v1/home`: one payload with the greeting data, Currently reading, streak, yearly goal, this month and Want to read.
- Shared schemas for the payload in `packages/shared/src/home.ts`.
- S1 at `/home`, replacing `HomePlaceholder`: greeting with an optional second line, the five sections above, the empty state.
- "Log progress" on each Currently reading card, through the SPEC 27 modal and its finish dialog.
- A "Set a yearly goal" link to `/settings` when the user has no goal for the current year.
- Cache refresh: every session, finish, status, archive and delete mutation also refreshes Home.
- i18n keys (EN and ES), unit, component, integration and e2e tests, docs updates (DESIGN S1, ARCHITECTURE §8, ROADMAP tick).

**Out of scope (for future specs):**

- Recent highlights section (M6.5).
- Feed, "For you" recommendations, bell icon with unread badge, "Install Verso" banner, "Your year in reading" banner ([F2]–[F5], PWA tasks).
- "Import from Goodreads" button in the empty state (M11, S15).
- `GET /v1/me/goals/{year}` and the Yearly goal section of Settings (M5.6). The link goes to `/settings` until then.
- `GET /v1/me/streak` (listed in ARCHITECTURE; nothing in F1 screens needs it beyond this payload and the session write answer).
- Stats screen and its endpoints (M7).
- Any new table or migration.

## Data model

This feature introduces no new tables. It reads `UserBook`, `Reading`, `ReadingSession`, `YearlyGoal` and `User.timeZone` (SPEC 11, 19, 26).

Shared schemas in `packages/shared/src/home.ts`:

```ts
// What the second line under the greeting says, or null for no line
homeLineSchema =
  | { kind: 'STREAK', days: int }                       // days >= 1
  | { kind: 'PAGES_LEFT', title: string, pages: int }   // pages >= 1
  | { kind: 'NOT_LOGGED_TODAY' }

homeReadingItemSchema = {
  userBookId, workRef, title, authors: string[], coverUrl: string | null,
  progress: LibraryProgress | null,   // as in the library list
  rating: int | null,                 // the finish dialog skips its rating step when set
  readCount: int,                     // finished readings, for "Read 2×"
  isReread: boolean,                  // the open reading has number > 1
}

homeWantItemSchema = { userBookId, workRef, title, authors: string[], coverUrl: string | null }

homeResponseSchema = {
  displayName: string,
  timeOfDay: 'MORNING' | 'AFTERNOON' | 'EVENING',   // in the user's time zone
  line: homeLine | null,
  libraryTotal: int,                // books in the library, archived excluded
  reading: homeReadingItem[],       // at most 20
  streak: Streak,                   // SPEC 26 streakSchema
  goal: { year: int, target: int | null, finished: int },
  month: { pagesRead: int, booksFinished: int, avgPagesPerDay: int },
  wantToRead: { items: homeWantItem[], total: int },   // items: at most 12
}
```

Conventions:

- "Today", the month and the year are local dates in the user's time zone (`User.timeZone`).
- Percentages stay basis points (0–10000). `avgPagesPerDay` is a whole number.

## Behavior

- **Endpoint.** `GET /v1/home`: 200 with `homeResponseSchema`; 401 without a session. No rate limit bucket (the per-user throttler guard of the library controllers applies, as on every read). Owned by the `library` module (ARCHITECTURE §7: Home aggregate). It reads the reading module through its exported `ReadingService`, and the book lists through `LibraryListRepository`, whose recorded read-only exception widens to this endpoint (as SPEC 28 did for the detail).
- **timeOfDay.** `MORNING` from 05:00 to 11:59, `AFTERNOON` from 12:00 to 17:59, `EVENING` from 18:00 to 04:59, on the clock of the user's time zone. The web shows "Good morning / afternoon / evening, {first word of displayName}".
- **line.** As in the design reference (`docs/design`). First rule that applies wins; `null` for an empty library:
  1. `STREAK` after a session today: "{n} days in a row" ("1 day in a row").
  2. `PAGES_LEFT` otherwise, for the Currently reading book closest to its end (fewest pages left) that has a page count and a current page below it: `pages = pageCount − currentPage`. The text is "{pages} pages left in {title} · no reading logged today".
  3. `NOT_LOGGED_TODAY` otherwise: "No reading logged today".
- **reading.** Books with status `READING` and not archived, newest activity first (the open reading's `updatedAt`, then `addedAt`), at most 20. A card shows cover, title, authors, a thin progress bar with "p. 150 of 300" or "50%" (the book's progress style, as the library list), and "Log progress". `isReread` shows "Reread · Read {readCount}×" on the card.
- **streak.** `ReadingService.streak(userId, today)` (SPEC 25, 26): current number plus the last 7 days. The card shows "{n} days" (singular "1 day") and seven marks: filled brass for a day read, outline for a day not read, oldest first, today last. Each mark has an accessible label with its date and state.
- **goal.** `year` is the current year in the user's time zone. `target` is `YearlyGoal.targetBooks` or `null`. `finished` counts `FINISHED` readings whose `finishedOn` falls in that year; rereads count each time; a reading with no `finishedOn` does not count. Archived books still count. With a target the card shows "{finished} of {target} books" and a progress bar capped at 100%; at or above the target the bar is full and the text stays the same. With `target: null` the card shows "Set a yearly goal" linking to `/settings`.
- **month.** The current local month. `pagesRead` is the sum of `ReadingSession.pagesRead` with `localDate` in the month (null counts as 0). `booksFinished` counts `FINISHED` readings with `finishedOn` in the month. `avgPagesPerDay = round(pagesRead / dayOfMonth)`, where `dayOfMonth` is today's day number (1 to 31). Archived books still count.
- **wantToRead.** Books with status `WANT_TO_READ`, not archived, newest `addedAt` first, at most 12 in `items`; `total` is the full count. The row is a horizontal row of covers linking to the work page. "See all" links to `/library?status=WANT_TO_READ` when `total` is above 0. Empty: "Nothing waiting yet" and a link "Find a book" to `/search`.
- **Currently reading empty.** With books in the library but none in Reading: "You're not reading anything right now" and a link "Pick your next book" to `/library?status=WANT_TO_READ`, even when that tab is empty (it then shows its own empty state).
- **Log progress.** The card button calls `useOpenLogProgress` inside a `LogProgressHost` that wraps Home, so finishing a book removes its card without closing the finish dialog (SPEC 27). After a save the Home query refreshes.
- **Empty state (new user).** Shown when `libraryTotal` is 0, instead of every section: heading "Start by adding the book you're reading", an inline search field that goes to `/search?q=…` on submit, and no Goodreads button yet. The greeting stays above it.
- **Auth.** The page follows the same session check and redirect to `/sign-in` as the other app screens.

### UI states: S1 Home

- **Normal:** greeting, sections in the order of DESIGN S1 (Currently reading, Streak, Yearly goal, This month, Want to read), real data.
- **Loading:** skeleton of the greeting and of every section; no layout jump when data arrives.
- **Empty:** the new-user state above; a section with no data shows its own short message (carousel and Want to read above; goal shows its link; streak shows 0 days and seven outline marks; this month shows zeros).
- **Error:** one message with Retry (the whole payload failed). A failing "Log progress" shows its own toast and leaves the card usable.
- **Light and dark:** tokens only, no raw hex, no emojis.
- **Mobile and desktop:** the carousel scrolls and snaps horizontally by touch and by keyboard; sections stack in one column on a phone and sit in three columns from tablet width; Currently reading cards are horizontal (cover left, title, bar and button right); Want to read is a grid of 3 covers per row on a phone and 6 from tablet; section labels are small uppercase text, as in docs/design; no horizontal scroll on the page.
- **Accessibility:** one `h1` (the greeting); each section has a heading; covers have alt text "Cover of {title}, by {authors}"; the carousel is a labeled region reachable by keyboard; progress bars have `role="progressbar"` with values; reduced motion disables the snap animation.

## Implementation plan

1. Shared: `packages/shared/src/home.ts` with the schemas above, exported from the index, plus unit tests (line union, bounds, caps).
2. Domain, pure and with unit tests: `HomeGreeting` in `apps/api/src/modules/library/domain/` (`timeOfDay(now, timeZone)` boundaries and DST, `line(...)` rule order) and `MonthSummary` (average, day 1, day 31, null pages).
3. Reading module: `ReadingService.pagesReadBetween(userId, from, to)` and `finishedBetween(userId, from, to)` (the month and the year use the same two) with repository queries and integration tests (time-zone edge days, rereads, undated readings, archived books counted).
4. Users module: `UsersService.goalTarget(userId, year)` reads the yearly goal; the library module imports `UsersModule` (ARCHITECTURE §7). Library module: `HomeService` and `GET /v1/home` in a controller, queries for reading and want-to-read lists in `LibraryListRepository`, `libraryTotal`. Integration tests: 401, empty user, full payload, caps (20 and 12), order, archived books out of the lists but in the counts, another user's data never shows.
5. i18n: EN and ES keys for S1 (greeting, lines, sections, empty states, link labels). The message parity test passes.
6. Web data layer in `apps/web/src/features/home/`: `use-home`, `queryKeys.home`, and Home refresh added to the shared invalidation in `library-cache.ts`. Unit tests.
7. Screen: `HomePage` replacing `HomePlaceholder`, `Greeting`, `ReadingCarousel` and `ReadingCard`, `StreakCard`, `GoalCard`, `MonthCard`, `WantToReadRow`, `HomeEmpty`, skeleton and error state, wrapped in `LogProgressHost`. Component tests.
8. `e2e`: `apps/e2e/tests/home.spec.ts`; helpers in `support/library-api.ts`; axe scan of Home (light and dark) in `tests/a11y.spec.ts`; mobile case in `responsive.mobile.spec.ts`; update the existing e2e tests that expect the placeholder (`auth`, `onboarding`, `shell`). Docs: DESIGN S1 and S9, ARCHITECTURE §7 (module table and read exception) and the §8 `GET /v1/home` row, ROADMAP tick.

## Acceptance criteria

- [x] `GET /v1/home` returns the payload for an authenticated user and 401 without a session.
- [x] A user with no books gets `libraryTotal` 0, empty lists, streak 0, `goal.target` null, `goal.finished` 0 and zeros in `month`.
- [x] `reading` holds only non-archived Reading books, newest activity first, at most 20; `wantToRead.items` holds at most 12 newest first and `total` is the full count.
- [x] `isReread` is true for a book whose open reading has number 2 or more, and `readCount` counts finished readings.
- [x] `goal.finished` counts finished readings dated in the current year in the user's time zone, counts a reread twice, and ignores a reading with no finish date.
- [x] `month.pagesRead` sums the month's sessions and `avgPagesPerDay` equals `round(pagesRead / dayOfMonth)`; a session on the last day of the previous month in the user's time zone is not counted.
- [x] `timeOfDay` is `MORNING` at 05:00, `AFTERNOON` at 12:00, `EVENING` at 18:00 and at 04:59, in the user's time zone.
- [x] `goal.year` follows the user's clock at New Year: at 23:30 UTC on 31 December a user in Pacific/Auckland gets the next year and only that year's finished readings.
- [x] `timeOfDay` follows daylight saving time of the user's zone (a July and a December case in New York).
- [x] `line` follows the rule order: a session today gives the streak; without one, the book with the fewest pages left gives "{n} pages left in {title} · no reading logged today"; without pages to count it is "No reading logged today"; an empty library gets `null`.
- [x] Another user's books, sessions and goal never appear in the payload.
- [x] Home shows a greeting with the right time-of-day word and the first word of the display name.
- [x] A Currently reading card shows cover, title, author, bar and "p. 150 of 300" (or "50%"); "Reread · Read 2×" appears for a reread.
- [x] "Log progress" on a card opens the modal; saving updates the card's bar and the streak without a reload; finishing a book removes its card and the finish dialog stays open.
- [x] The streak card shows the current number and seven marks, filled for the days read.
- [x] With a goal of 3 and 1 book finished the card shows "1 of 3 books" and a bar at one third; without a goal it shows "Set a yearly goal" linking to `/settings`.
- [x] This month shows pages read, books finished and average pages per day.
- [x] The Want to read row shows covers linking to the work page; "See all" opens the Library on the Want to read tab.
- [x] A new user (empty library) sees the empty state with the search field; submitting a query goes to `/search?q=…`; no Goodreads button exists.
- [x] A user with books but none in Reading sees the Currently reading empty message and the other sections.
- [x] Recent highlights, Feed, "For you", bell icon and the install banner do not exist.
- [x] Spanish copy shows with locale `es`; EN and ES message keys match.
- [x] Keyboard only: reach every control, scroll the carousel, open and close the modal with focus returning to its button.
- [x] `apps/e2e/tests/home.spec.ts` passes (empty state, populated Home, Log progress and finish from a card, streak marks, goal with and without target, this month, Want to read and See all, a second user's isolation, unauthenticated visit, Spanish); axe scan clean in light and dark; mobile case passes.
- [x] `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` pass.

### UI states: S1 Home

- [x] **Normal:** renders with real data and all elements present.
- [x] **Loading:** skeleton of greeting and sections, no layout jump.
- [x] **Empty:** new-user state; per-section empty messages.
- [x] **Error:** message with Retry; a failing "Log progress" shows a toast.
- [x] **Light theme:** all states legible, tokens only.
- [x] **Dark theme:** all states legible, tokens only.
- [x] **Mobile:** all states work at phone width, no horizontal scroll.
- [x] **Desktop:** all states work at desktop width.

## Verification

Run `docker compose up -d` first: the integration and e2e tests need Postgres and Mailpit. Then `pnpm --filter @verso/shared test` (step 1), `pnpm --filter api test` (steps 2 to 4), `pnpm --filter @verso/i18n test` (step 5), `pnpm --filter web test` (steps 6 and 7), `pnpm --filter @verso/e2e exec playwright test tests/home.spec.ts` (step 8) and finally `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e`.

## Decisions

- **Yes:** the "Set a yearly goal" link goes to `/settings`. The Yearly goal section arrives in M5.6; a link to a missing route would be broken until then. (User decision.)
- **Yes:** the empty state shows only when the library has no books (archived excluded). A reader with Want to read books still gets a useful Home. (User decision.)
- **Yes:** `avgPagesPerDay` divides by the days elapsed in the month, today included. Stable and honest about quiet days. (User decision.)
- **Yes:** the goal counts every finished reading dated in the year, rereads included. Matches how the reader experiences "books read". (User decision.)
- **Yes:** the Want to read row shows 12 covers. Enough to pick from without a long row. (User decision.)
- **Yes:** a user whose books are all archived sees the new-user state, because archived books are out of `libraryTotal`. Accepted edge case; Settings → Data lists them.
- **Yes:** the greeting line follows the design reference: streak after a session today, else pages left plus "no reading logged today", else "No reading logged today". (Fixed in review after the user compared Home with the design.)
- **Yes:** goal and month counts include archived books. Archiving tidies the Library; it does not undo reading. (Claude proposal; not asked.)
- **Yes:** the server sends `timeOfDay` and `line` as data and the web writes the words. Copy stays in `packages/i18n`, and the time zone is the user's setting, not the browser's.
- **Yes:** the home queries live in `LibraryListRepository` and `ReadingService`. The recorded exception already covers reading the catalog and reading tables, and a second repository would duplicate the joins.
- **No:** Recent highlights placeholder, Goodreads button, bell icon, install banner. Each belongs to a later task and the scope rule forbids placeholders.
- **No:** `GET /v1/me/streak`. Nothing in F1 calls it; the streak comes in this payload and in the session write answer.
- **No:** a rate limit bucket. It is a read, like the library list.

## Risks

| Risk | Mitigation |
| --- | --- |
| Cold start of the free API makes Home slow | One request for the whole screen; skeleton while it loads; the waking state of `lib/waking-state.ts` applies as on other screens. |
| Time-zone edge: month, year or "today" differ between server and user | All boundaries use the user's `timeZone`; integration tests cover the first and last day of a month and the new year. |
| Home shows stale data after a mutation elsewhere | Every session, finish, status, archive and delete mutation invalidates the Home key in `library-cache.ts`. |
| Existing e2e tests expect the placeholder after sign-in | Update them in the same step and list them in the PR. |
| The payload grows with later sections (highlights, feed) | Each section is its own key; M6.5 adds one without changing the others. |

## What is **not** in this spec

- Recent highlights, Feed, recommendations, bell icon, install banner, year-in-reading banner.
- "Import from Goodreads" button.
- `GET /v1/me/goals/{year}` and the Settings goal section.
- `GET /v1/me/streak` and any Stats endpoint.
- Any new table or migration.
