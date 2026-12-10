# SPEC 28 — My book detail: header, Sessions and Readings (M5.4)

> **Status:** Implemented
> **Depends on:** SPEC 18, SPEC 19, SPEC 20, SPEC 21, SPEC 22, SPEC 23, SPEC 24, SPEC 25, SPEC 26, SPEC 27
> **Date:** 2026-12-09
> **Objective:** Add the S8 book detail screen at `/library/[id]` with the header (status, progress, rating, tags, lifecycle menu), a Sessions tab and a Readings tab with editable dates, plus the three endpoints it needs (`GET /v1/library/{id}`, `GET /v1/library/{id}/readings`, `PATCH /v1/readings/{id}`) and `rating` on `PATCH /v1/library/{id}`.

## Why this spec exists

S8 is the screen the rest of F1 hangs on: Library cards, the work page and Home all point at it. SPEC 22 opens the work page from a card "until S8 exists", SPEC 24 opens the Remove dialog from the card menu until S8 exists, and SPEC 27 opens the Log progress modal from the Library only. This spec builds S8 and rewires those entry points. The Annotations and Review tabs belong to M6 and are not built here.

## Scope

**In:**

- Route `apps/web/src/app/(app)/library/[id]/page.tsx`, id = `userBookId`.
- `GET /v1/library/{id}`: book detail of the session user.
- `GET /v1/library/{id}/readings`: reading history, newest number first.
- `PATCH /v1/readings/{id}`: edit `startedOn` and `finishedOn`.
- `PATCH /v1/library/{id}` accepts `rating` (integer 0–100, or `null` to clear), only while the book is Read (clearing works in any status).
- S8 header: cover, title, authors, edition line with "Change" (opens S4, SPEC 18 flow), status dropdown (the Add-to-library control in its in-library form), progress bar with numbers and "Log progress" button (Reading only), rating input in the user's `ratingStyle`, tags (add and remove, color chips), "Read ×N" counter, "⋯" menu.
- "⋯" menu items: Reread (Read), Abandon (Reading), Resume and Start over (Abandoned), Remove from library (the SPEC 24 dialog).
- Tabs: **Sessions** (list, edit, delete, "Load more") and **Readings** (history, editable dates, "Date unknown").
- Rating step in `FinishDialog` after Yes: optional `RatingInput` with "Save rating" and "Skip" (SPEC 27 deferred it to this spec).
- Rewire entry points: Library grid card and list row open S8; work page "Go to my book" link; "Back" button on S8.
- Library `LibraryItem` gets `rating` already or keeps it; no change if present.
- i18n keys (EN and ES), unit, component, integration and e2e tests, docs updates (DESIGN S3/S7/S8/S9, ARCHITECTURE §7 and §8, ROADMAP tick).

**Out of scope (for future specs):**

- Annotations tab and its buttons (M6.2). Review tab and review prompt (M6.4).
- "Hide from my profile" and "Visibility of this book's annotations" in the "⋯" menu (M6.3).
- "Add highlight" and "Add bookmark" in the Log progress modal (M6.2).
- Home entry point of the modal (M5.5), streak display (M5.5).
- Adding a reading by hand, deleting a reading, or editing a reading's progress. Progress changes only through sessions.
- Moving the finish date of a book without changing its reading (there is no other date).

## Data model

No new table and no migration. `Reading.startedOn`, `Reading.finishedOn` (SPEC 19) and `UserBook.rating` (SPEC 19, CHECK 0–100) exist.

Shared schemas in `packages/shared/src/library.ts`:

```ts
// PATCH /v1/library/{id}: at least one of status, editionRef, progressStyle, rating
updateLibraryBodySchema = { status?, editionRef?, progressStyle?, rating?: int 0..100 | null }

// GET /v1/library/{id}
libraryDetailSchema = {
  userBookId, workRef, editionRef, title, authors: [{ ref, name }],
  status, readCount, rating: int | null,
  edition: { ref, language, publisher, year, pageCount, coverUrl },
  progress: LibraryProgress | null,   // only while Reading, as in the list item
  tags: [{ id, name, color }],
}

// GET /v1/library/{id}/readings
readingSchema = { id, number, state, startedOn: date|null, finishedOn: date|null, currentPage, percentBp }
readingsResponse = { items: Reading[] }          // number descending, no cursor

// PATCH /v1/readings/{id}: at least one key
updateReadingBodySchema = { startedOn?: date | null, finishedOn?: date | null }
```

### Behavior

- **Detail read.** 200 with `libraryDetailSchema`. 404 `NOT_FOUND` for a missing, foreign or archived book. No rate limit bucket. The read goes through `LibraryListRepository`, whose recorded read-only exception (ARCHITECTURE §7) widens to this endpoint.
- **Readings read.** 200 `{ items }`, every reading of the book, highest `number` first. 404 as above. No rate limit bucket.
- **Reading edit.** 200 with the updated reading. `null` clears a date and the UI then shows "Date unknown".
  - A date is never after today in the user's time zone: 400 `READING_DATE_IN_FUTURE`.
  - `finishedOn` is only allowed on a `FINISHED` reading: 422 `FINISHED_DATE_NOT_ALLOWED` for `IN_PROGRESS` and `ABANDONED` readings.
  - `finishedOn` is never before `startedOn` when both are set: 400 `READING_DATES_ORDER`. The check uses the stored value of the date not sent.
  - `startedOn` is editable in every state.
  - Check order: 400 `VALIDATION_ERROR`, then 400 `READING_DATE_IN_FUTURE`, then 422 `FINISHED_DATE_NOT_ALLOWED`, then 400 `READING_DATES_ORDER`. `finishedOn: null` on a reading that is not `FINISHED` is allowed (a clear of nothing). A reading id that is not a UUID is 400 `VALIDATION_ERROR`, as is a book id.
  - 404 `NOT_FOUND` for a missing reading, a foreign one or one of an archived book. Counts against `writes` (429 `RATE_LIMITED`). The `UserBook` row is locked while the change runs. The streak is not affected (streaks use sessions only).
- **Rating.** `rating` sets `UserBook.rating`; `null` clears it. A number needs the book to be `READ` after the request, else 422 `RATING_NOT_ALLOWED`; `null` works in any status. Writes nothing else. The same value leaves the book unchanged. 400 `VALIDATION_ERROR` outside 0–100 or non-integer. The web sends `Rating.fromInput(style, value)` from `packages/shared/src/rating.ts`; it never sends a raw star count.
- **Status dropdown.** Reuses the existing control and `PATCH` with `status` (SPEC 21). After a change the detail, readings, sessions and library caches refresh.
- **Lifecycle menu.** Reread, Abandon, Resume and Start over call the SPEC 21 endpoints. Reread and Start over open a new reading, so the Readings tab shows it after the refresh.
- **Progress and "Log progress".** The header shows `progress` (bar, "p. 150 of 300 (50%)" or "50%"). "Log progress" opens the SPEC 27 modal for a `READING` book. After saving, detail, sessions and readings refresh.
- **Sessions tab.** Uses `GET /v1/library/{id}/sessions` (SPEC 26), newest first, "Load more" through the cursor. Each row: date, "from → to" in the book's unit, pages read, Edit and Delete. Edit opens a small dialog with the date and the page or percent (SPEC 27 form pieces). Delete asks for confirmation. Both call `PATCH` and `DELETE` on `/v1/sessions/{id}` and then refresh the detail, readings and sessions. A session of a `FINISHED` or `ABANDONED` reading shows normally; editing it does not change the reading's progress (SPEC 26).
- **Readings tab.** One row per reading: "Reading 2 · started Mar 3, 2026 · in progress", "Reading 1 · Jan 2 – Feb 10, 2025 · finished", "Abandoned at p. 120" (or percent without pages). A missing date shows "Date unknown". "Edit dates" opens a dialog with a start date and, for a finished reading, a finish date, each clearable. Errors from the API show under the field.
- **Finish dialog rating step.** After Yes (finish) and the shimmer, the dialog shows "How would you rate it?" with the `RatingInput` in the user's style, "Save rating" (calls `PATCH` with `rating`) and "Skip". Nothing blocks closing it. The step shows only if the book has no rating yet.
- **Entry points.** The grid card and list row link to `/library/{userBookId}`; "Go to my book" on S3 links to the same path. The card quick menu and the S3 "Remove from library" button stay. After "Remove from library" on S8 the user returns to the Library; Undo on "Book archived" restores and stays on the Library.
- **Not found.** `/library/{id}` for a missing, foreign or archived book shows the not-found state with a link to the Library. An invalid id (not a UUID) shows the same state.

### UI states: S8 book detail

- **Normal:** header with all controls, tabs Sessions and Readings, Sessions tab active first.
- **Loading:** skeleton of the header (cover, three text lines, bar, rating) and of the tab list; no layout jump.
- **Empty:** Sessions tab with no sessions: "No sessions yet" and, for a `READING` book, a "Log progress" button. Readings tab always has at least one row for a book with a status other than Want to read; for Want to read it says "No readings yet". No progress bar number for a book without progress ("Not started").
- **Error:** the detail failing shows a message and Retry. A failing tab shows its own message and Retry without hiding the header. A failing mutation shows a toast and leaves the control usable.
- **Light and dark:** tokens only, no raw hex.
- **Mobile and desktop:** cover above the info on a phone and left of it on desktop; tabs scroll if needed; no horizontal scroll; the session and reading rows stack their actions on a phone.
- **Accessibility:** tabs follow the WAI-ARIA tabs pattern (arrow keys); rating and status controls are labeled; dialogs trap and return focus; the cover has alt text "Cover of {title}, by {authors}".

## Implementation plan

1. Shared: `rating` in `updateLibraryBodySchema`, `libraryDetailSchema`, `readingSchema`, `readingsResponse`, `updateReadingBodySchema`, with unit tests (bounds, null, at-least-one rule).
2. Reading domain: pure `ReadingDateEdit` class in `apps/api/src/modules/reading/domain/` (future, order, state rules) with unit tests including time-zone edge days. API: `PATCH` `rating` in `LibraryService.write`; `GET /v1/library/{id}`; `GET /v1/library/{id}/readings`; `PATCH /v1/readings/{id}` in `ReadingService` and a controller. Integration tests for each: happy path, 401, another user 404, archived 404, validation and every error code above, rating set, clear and no-op.
3. i18n: EN and ES keys for S8, tabs, rows, dialogs, toasts, the finish rating step and the not-found state. Message parity test passes.
4. Web data layer in `apps/web/src/features/book-detail/`: `use-library-detail`, `use-readings`, `use-update-reading`, `use-sessions`, `use-update-session`, `use-delete-session`, `use-set-rating`, cache keys in `lib/query-keys.ts`. Unit tests.
5. Route and header: `BookDetailPage`, `BookHeader` (cover, edition line, status, progress, "Log progress", rating, tags, "Read ×N"), "⋯" menu, Back button, skeleton, error and not-found states. Component tests.
6. Tabs: `SessionsTab` with edit and delete dialogs, `ReadingsTab` with the edit-dates dialog. Component tests (rows, "Date unknown", API errors under fields).
7. `FinishDialog` rating step. Rewire card, list row and S3 link; update their component tests.
8. `e2e`: `apps/e2e/tests/book-detail.spec.ts`; helpers in `support/library-api.ts`; axe scan of S8 (light and dark) in `tests/a11y.spec.ts`; mobile case in `responsive.mobile.spec.ts`. Update affected existing e2e tests (`library`, `work`, `archive`, `log-progress`). Update DESIGN S3, S7, S8, S9, ARCHITECTURE §7 and §8, tick M5.4 in `ROADMAP.md`. Postgres must be running.

## Acceptance criteria

- [x] `GET /v1/library/{id}` returns the detail shape for an own book; 401 without a session; 404 for a missing, another user's or an archived book.
- [x] `GET /v1/library/{id}/readings` returns every reading, highest number first; 401 and 404 as above.
- [x] `PATCH /v1/readings/{id}` with a valid start date returns 200 and stores it; `null` clears it.
- [x] `PATCH /v1/readings/{id}` with a date after today in the user's time zone returns 400 `READING_DATE_IN_FUTURE`; `finishedOn` on a non-finished reading returns 422 `FINISHED_DATE_NOT_ALLOWED`; `finishedOn` before `startedOn` returns 400 `READING_DATES_ORDER`; empty body 400 `VALIDATION_ERROR`.
- [x] `PATCH /v1/readings/{id}` returns 404 for a missing, another user's or an archived book's reading, and 401 without a session.
- [x] `PATCH /v1/library/{id}` with `{ rating: 80 }` stores 80; `{ rating: null }` clears it; `{ rating: 101 }`, `{ rating: 1.5 }` and an empty body return 400; the status and readings stay unchanged.
- [x] Opening a Library card or list row goes to `/library/{id}`; "Go to my book" on S3 goes to the same page.
- [x] The header shows cover, title, authors, edition line, status, progress, rating, tags and "Read ×2" for a twice-read book.
- [x] Choosing 4 stars with `STARS_WHOLE` stores 80; with `DECIMAL_10` the same book shows 8.0; clearing the rating leaves the input empty.
- [x] Changing the status from the dropdown updates the header and the Readings tab without a reload.
- [x] "⋯" shows Reread only for Read, Abandon only for Reading, Resume and Start over only for Abandoned, and always Remove from library; each action works and the Readings tab shows the new reading after Reread and Start over.
- [x] Adding and removing a tag in the header persists after a reload.
- [x] "Log progress" appears for a Reading book only; saving a session updates the bar and the Sessions tab.
- [x] The Sessions tab lists sessions newest first with "from → to" and pages read; editing a session changes the row; deleting asks for confirmation and removes the row; "Load more" fetches the next page.
- [x] The Readings tab shows "Reading 2 · started … · in progress", a finished range and "Abandoned at p. 120"; a missing date shows "Date unknown"; saving new dates updates the row; a finish date before the start date shows the error under the field.
- [x] After "Yes" in the finish dialog the rating step appears for an unrated book, "Save rating" stores the rating and "Skip" closes without one; a rated book skips the step.
- [x] Remove from library on S8 archives or deletes the book and returns to the Library; the book is gone from the Library.
- [x] `/library/{id}` of another user's book, an archived book, a missing id and a non-UUID id show the not-found state.
- [x] The Annotations and Review tabs and the Hide and Visibility menu items do not exist.
- [x] Spanish copy shows with locale `es`; EN and ES message keys match.
- [x] Keyboard only: reach every control, switch tabs with the arrow keys, open and close each dialog with focus returning to its trigger.
- [x] `apps/e2e/tests/book-detail.spec.ts` passes (header, rating, status, menu actions, tags, Log progress, sessions edit and delete, readings dates and errors, finish rating step, remove, not found for a foreign book, Spanish); axe scan clean in light and dark; mobile case passes; existing e2e tests changed by the new links pass.
- [x] `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` pass.

### UI states: S8 book detail

- [x] **Normal:** renders with real data and all elements present.
- [x] **Loading:** header and tab skeleton, no layout jump.
- [x] **Empty:** "No sessions yet" (with "Log progress" for Reading books); "No readings yet" for Want to read.
- [x] **Error:** detail error with Retry; a failing tab keeps the header; a failing mutation shows a toast.
- [x] **Light theme:** all states legible, tokens only.
- [x] **Dark theme:** all states legible, tokens only.
- [x] **Mobile:** all states work at phone width, no horizontal scroll.
- [x] **Desktop:** all states work at desktop width.

## Decisions

- **Yes:** Sessions and Readings tabs only. Annotations and Review ship in M6.2 and M6.4 and the scope rule forbids placeholders. (User decision.)
- **Yes:** "⋯" holds the lifecycle actions and Remove. Hide and annotation visibility join in M6.3. (User decision.)
- **Yes:** route `/library/[id]` by `userBookId`, linked from cards, rows and S3. The Library is where books are found and the id is already in every list item. (User decision.)
- **Yes:** `rating` on `PATCH /v1/library/{id}`, set (Read books only) and clear, no review prompt. The S8 header shows the rating input only while the book is Read. ARCHITECTURE already says rating "comes later" on that endpoint. (User decision.)
- **Yes:** a rating step in `FinishDialog`. SPEC 27 deferred "the rating prompt after finishing" to M5.4 and DESIGN S8 asks for it. It is optional and skippable. (Claude proposal; not asked, change it in review if unwanted.)
- **Yes:** `finishedOn` only on `FINISHED` readings. An open or abandoned reading has no finish date in the lifecycle (§6.1).
- **Yes:** reading dates never after today, finish never before start. Same rule as SPEC 20 for the add dates.
- **Yes:** the detail read lives in `LibraryListRepository`. It already reads the catalog tables under a recorded exception; a second repository would duplicate the joins.
- **No:** editing a reading's progress, adding or deleting a reading by hand. Sessions are the only progress input (SPEC 26).
- **No:** a cursor on `GET .../readings`. A book has few readings.
- **Yes:** the web sends `Rating.fromInput(style, value)`; the API only knows 0–100.
- **No:** removing the "Remove from library" button from S3 or the card menu. Both stay.

## Risks

| Risk | Mitigation |
| --- | --- |
| Editing a session changes the open reading's progress while the header shows an old value | Every session and reading mutation refreshes detail, readings, sessions and library caches. |
| Date edit races with a lifecycle action in another tab | The `UserBook` row is locked while the change runs; the check uses stored values. |
| Time-zone edge: "today" differs between browser and user setting | The API is the authority and uses the user's time zone; the date inputs set `max` from the same zone. |
| Existing e2e tests expect cards to open the work page | Update them in the same step and list them in the PR. |

## What is **not** in this spec

- Annotations tab, Review tab and review prompt.
- Hide from profile and annotation visibility.
- Home entry point and streak display.
- Manual readings and reading progress edits.
- Any new table or migration.
