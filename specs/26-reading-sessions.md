# SPEC 26 — Reading sessions API and edition-change conversion (M5.2)

> **Status:** Implemented
> **Depends on:** SPEC 19, SPEC 21, SPEC 25
> **Date:** 2026-12-08
> **Objective:** Add the `ReadingSession` table and the sessions endpoints (list, log, edit, delete) with streak and `suggestFinish`, and make an edition change convert the progress of the book's readings.

## Why this spec exists

Until now nothing records progress: `Reading.percentBp` stays 0 and `hasSessions` is hard-coded to `false` in `ReadingService.transition`. Sessions are the only way progress enters the system, and they feed streaks (M5.5) and stats (M7). This spec fixes how a session derives its range, how the reading follows its sessions, and what happens to progress when the edition changes. M5.3 (Log progress modal) and M5.4 (Sessions tab) then only build screens on it.

## Scope

**In:**

- `ReadingSession` table and migration.
- `GET` and `POST /v1/library/{id}/sessions`, `PATCH` and `DELETE /v1/sessions/{id}`.
- `POST` and `PATCH` answer with the new reading progress, `suggestFinish` and the streak (from `StreakCalculator`).
- Pure domain `SessionLedger` (derives `from`, `pagesRead` and the reading position from a list of sessions) with unit tests.
- `ReadingService.transition` reads the real `hasSessions`.
- Edition change (`PATCH /v1/library/{id}` with `editionRef`) converts the progress of the in-progress and abandoned readings that have progress, with `Progress.convertTo`.
- Integration tests (including unauthorized and forbidden) and Playwright e2e through `page.request`.
- Tick M5.2 in `ROADMAP.md`; update ARCHITECTURE §5 (`Progress.fromPercent` takes an optional page count), §5.3, §6.1 and §8 for the points marked in Decisions.

**Out of scope (for future specs):**

- Log progress modal, `progressStyle` toggle and its per-book memory, finish dialog (M5.3).
- Book detail and Sessions tab UI (M5.4). Editing reading dates (`PATCH /v1/readings/{id}`) and `GET /v1/library/{id}/readings` (M5.4).
- `GET /v1/me/streak` and the Home streak block (M5.5).
- Stats queries on sessions (M7).
- Rewriting past sessions when the edition changes.

## Data model

```prisma
model ReadingSession {
  id            String   @id
  readingId     String
  reading       Reading  @relation(fields: [readingId], references: [id], onDelete: Cascade)
  userId        String
  user          User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  localDate     DateTime @db.Date            // date in the user's time zone at write time
  pageCount     Int?                         // page count of the edition when logged
  fromPage      Int?
  toPage        Int?
  fromPercentBp Int
  toPercentBp   Int
  pagesRead     Int?                         // null when from or to has no page
  createdAt     DateTime @default(now()) @db.Timestamptz(3)
  updatedAt     DateTime @updatedAt @db.Timestamptz(3)

  @@index([readingId, localDate])
  @@index([userId, localDate])
}
```

The migration adds CHECKs: `fromPercentBp` and `toPercentBp` between 0 and 10000, `fromPage`, `toPage` and `pagesRead` not negative, `pageCount` above 0.

Shared Zod schemas in `packages/shared/src/sessions.ts` (the API contract):

```ts
// POST body: exactly one of page or percentBp
logSessionBody = { localDate?: 'YYYY-MM-DD', page?: int >= 0, percentBp?: int 0..10000 }
// PATCH body: at least one field; page and percentBp are mutually exclusive
updateSessionBody = { localDate?, page?, percentBp? }

SessionItem = { id, readingNumber, localDate, fromPage, toPage, fromPercentBp, toPercentBp, pagesRead }
SessionList = { items: SessionItem[], nextCursor: string | null }
SessionWrite = {
  session: SessionItem,
  reading: { number, percentBp, currentPage, pageCount },
  suggestFinish: boolean,
  streak: { current, longest, last7: { date, read }[] },
}
```

New problem codes in `packages/shared/src/problem.ts`: `NO_OPEN_READING` (409), `PAGE_COUNT_UNKNOWN` (422), `PROGRESS_OUT_OF_RANGE` (422).

### Session rules

- `POST` logs the **new position**. `localDate` defaults to today in the user's time zone and is never after it (400 `READING_DATE_IN_FUTURE`).
- The book needs an open reading, that is status `READING` (409 `NO_OPEN_READING` otherwise). The session belongs to that reading.
- On `POST`, `page` needs the saved edition to have a page count (422 `PAGE_COUNT_UNKNOWN`) and must not exceed it (422 `PROGRESS_OUT_OF_RANGE`). On `PATCH` the same checks use the `pageCount` stored on the session itself (the scale it was logged in), and an edit never rewrites that column. The service owns these rules; the migration CHECKs only guard the ranges. `percentBp` input on a book with a page count also stores the derived page, through `Progress.fromPercent`.
- Sessions of one reading are ordered by `localDate`, then `createdAt`. `from` of a session is the `to` of the one before it, or 0 for the first. Across an edition change the earlier `toPercentBp` is converted with the session's own `pageCount` (`Progress.fromPercent(prev.toPercentBp, pageCount)`), so `pagesRead` is always in one scale.
- `pagesRead` = `to.pagesSince(from)`: the page difference, `null` without pages, 0 when progress went backward.
- After every write (log, edit, delete) the ledger recomputes `from*` and `pagesRead` of **all** sessions of that reading, and the reading takes the `to` of its last session (`currentPage`, `percentBp`). With no sessions left the reading goes back to `currentPage` null and `percentBp` 0. Only an `IN_PROGRESS` reading gets its progress written: sessions of a `FINISHED` or `ABANDONED` reading can be edited or deleted without changing the reading.
- `suggestFinish` is true when the open reading's `percentBp` is 10000 after the write. The server never finishes the book by itself.
- `streak` has the shape of `StreakCalculator` (`{ current, longest, last7: { date, read }[] }`). It is computed from the distinct `localDate`s of all the user's sessions, including those of archived books and of finished or abandoned readings, and today in the user's time zone.
- For `PATCH` and `DELETE` of a session of a `FINISHED` or `ABANDONED` reading, `SessionWrite.reading` holds that reading's untouched values and `suggestFinish` is false.

### Endpoint rules

- `GET /v1/library/{id}/sessions?cursor=&limit=`: sessions of every reading of the book, newest `localDate` first (ties: newest `createdAt`, then `id`). `limit` 1-60, default 30. 200 `SessionList`. 400 `VALIDATION_ERROR` or `INVALID_CURSOR`. No rate limit bucket.
- `POST /v1/library/{id}/sessions`: 201 `SessionWrite`. Counts against `writes`. Errors above.
- `PATCH /v1/sessions/{id}`: 200 `SessionWrite`. Editing `localDate` can reorder the ledger. The same position and range rules apply.
- `DELETE /v1/sessions/{id}`: 204. Counts against `writes`.
- All four: 404 `NOT_FOUND` for a missing, foreign session or book, or an archived book. The `UserBook` row is locked while a write runs, as in SPEC 21.

### Edition change

When `PATCH /v1/library/{id}` changes the edition, inside the same transaction every `IN_PROGRESS` or `ABANDONED` reading of the book that has progress (`percentBp` above 0 or a `currentPage`) gets `Progress.fromPercent(percentBp, newPageCount)`, which is the same as `convertTo` from any old count: `percentBp` stays, `currentPage` is recomputed, and it becomes null when the new edition has no page count. A reading without progress is left as it is (its page stays null). `FINISHED` readings and all past sessions are not touched. The old page count is not needed, so it is not read.

## Implementation plan

1. Migration and schema: `ReadingSession`, CHECKs, relations on `Reading` and `User`. Add `packages/shared/src/sessions.ts`, the three problem codes and shared schema tests. Run `pnpm db:migrate` (Postgres must be running: `docker compose up -d`).
2. Domain: `apps/api/src/modules/reading/domain/session-ledger.ts` (`SessionLedger.apply`, `suggestFinish`) and `session-cursor.ts`, with unit tests (ordering, ties, backdated insert, delete, edit date, edition-change scale, backward progress, no pages).
3. `ReadingRepository` and `ReadingService`: session create, update, delete, list, owner lookup, ledger recompute and reading progress write. `transition` reads the real `hasSessions`. Integration tests on the service (real Postgres).
4. Sessions in the library module: `LibrarySessionsService` and `SessionsController` (`v1/library/:id/sessions`, `v1/sessions/:id`) using `LibraryRepository.lockActive`, the shared schemas and `StreakCalculator`. Integration tests per endpoint: happy path, validation, 401, another user's book and session (404), archived book (404), `NO_OPEN_READING`, `PAGE_COUNT_UNKNOWN`, `PROGRESS_OUT_OF_RANGE`, future date, `suggestFinish`, streak, cursor, edit and delete.
5. Edition change conversion in `LibraryService.write`: the saved edition after the change carries `pageCount`; call a new `ReadingService.convertForEdition`. Integration tests (150/300 to 200/400, to no page count, reading without progress, abandoned reading, finished reading untouched, sessions untouched).
6. `e2e`: add `apps/e2e/tests/sessions.spec.ts` and helpers in `apps/e2e/support/library-api.ts`. The fake catalog already has editions with different page counts (Frankenstein 280 and 166, Pride and Prejudice 480 and one without pages), so `support/fake-open-library.mjs` does not change. Update ARCHITECTURE (§5 `Progress` row, §5.3, §6.1, §8) and tick M5.2 in `ROADMAP.md`. Postgres must be running (`docker compose up -d`) for the migration and the tests.

## Acceptance criteria

- [x] `POST` on a `READING` book with `page` 150 on a 300-page edition returns 201, `reading.percentBp` 5000, `reading.currentPage` 150, `session.fromPage` 0, `session.pagesRead` 150.
- [x] A second `POST` with `page` 182 returns `fromPage` 150 and `pagesRead` 32.
- [x] `POST` with `percentBp` 2500 on a book without page count stores no page and `pagesRead` null.
- [x] `POST` with both or neither of `page` and `percentBp` returns 400 `VALIDATION_ERROR`.
- [x] `POST` with `page` on an edition without page count returns 422 `PAGE_COUNT_UNKNOWN`; `page` above the count returns 422 `PROGRESS_OUT_OF_RANGE`.
- [x] `POST` on a `WANT_TO_READ`, `READ` or `ABANDONED` book returns 409 `NO_OPEN_READING` and writes nothing.
- [x] `POST` with a `localDate` after today in the user's time zone returns 400 `READING_DATE_IN_FUTURE`.
- [x] A backdated session inserts into the ledger without moving the reading's progress when a later session exists.
- [x] A session on the same date as another one, created later, becomes the reading's position (tie by `createdAt`).
- [x] Reaching the last page or 10000 returns `suggestFinish` true and leaves the book in `READING`; any lower position returns false.
- [x] `streak.current` is 2 after sessions on two consecutive local days, in the user's time zone, and the sessions of an archived book still count.
- [x] `PATCH` recomputes the range of the next session; `DELETE` of the last session sets the reading back to the previous session's position, and to 0 when none is left.
- [x] Editing a session of a `FINISHED` or `ABANDONED` reading does not change that reading's progress, and the answer has `suggestFinish` false and the reading's untouched values.
- [x] `PATCH` with an empty body, or with both `page` and `percentBp`, returns 400 `VALIDATION_ERROR`; a `localDate` after today returns 400 `READING_DATE_IN_FUTURE`; a page on a session logged without a page count returns 422 `PAGE_COUNT_UNKNOWN`; a page past the session's page count returns 422 `PROGRESS_OUT_OF_RANGE`.
- [x] `DELETE` returns 204 and then the session is gone from the list.
- [x] After 120 writes in a minute the next write on these routes returns 429 `RATE_LIMITED`; the list `GET` is never limited.
- [x] `GET` lists sessions newest first across readings, with `readingNumber`, and paginates with `nextCursor`; a bad cursor returns 400 `INVALID_CURSOR`.
- [x] Every endpoint returns 401 without a session and 404 for another user's book or session, with nothing written.
- [x] A book with sessions is no longer discarded by the manual change to Want to read (it becomes `ABANDONED`), because `hasSessions` is real.
- [x] A reading without progress keeps `currentPage` null after an edition change.
- [x] Changing the edition from 150/300 to a 400-page edition gives `currentPage` 200 and `percentBp` 5000; to an edition without page count gives `currentPage` null and `percentBp` 5000.
- [x] An edition change leaves past sessions and `FINISHED` readings as they were; an `ABANDONED` reading converts; the next session after a change starts from the converted page (150/300 then 240 on a 400-page edition gives `fromPage` 200, `pagesRead` 40).
- [x] Deleting the book permanently removes its sessions.
- [x] `apps/e2e/tests/sessions.spec.ts` passes: log through `page.request`, the progress bar of the Library card (`role=progressbar`, `aria-valuenow`) shows the logged percent, streak in the response, unauthorized and forbidden cases, edition-change conversion.
- [x] `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` pass.

### UI states

N/A. This spec adds no screen or component. The Library card already shows the reading progress as a bar; the e2e checks that its value follows a logged session.

## Decisions

- **Yes:** a session stores the new position and derives `from` from the previous session by date. It fits the S9 form (page or percent) and the ARCHITECTURE columns.
- **No:** a pages-delta body. It does not fit the percent toggle.
- **Yes:** the reading follows the session with the latest `localDate`, not the last write. A backdated log must not move progress backward.
- **No:** reading follows the last write.
- **Yes:** after every write the ledger recomputes `from*` and `pagesRead` of the whole reading. A reading has few sessions, and it keeps the chain correct after edit and delete.
- **Yes:** `ReadingSession.pageCount` (not in ARCHITECTURE §5.3 yet; added there in this PR). Without it, `from` and `pagesRead` mix scales after an edition change.
- **Yes:** logging on a book without an open reading returns 409 `NO_OPEN_READING`. `ReadingLifecycle` stays the only place that opens readings.
- **No:** auto-start of a `WANT_TO_READ` book on log. It hides a status change.
- **Yes:** edition change converts only the reading (`IN_PROGRESS` and `ABANDONED`) and leaves past sessions as logged. Their `pagesRead` is history.
- **No:** rewriting sessions. It changes history and future stats. ARCHITECTURE §6.1 says "in-progress reading"; this adds the abandoned one, because resume continues from the saved page.
- **Yes:** the sessions endpoints live in the library module (`LibrarySessionsService`). It owns the `UserBook` lock and calls `ReadingService`, as in SPEC 21. `ReadingModule` never imports library.
- **Yes:** `POST` and `PATCH` return reading progress, `suggestFinish` and the streak in one answer, so the modal needs no second call.
- **No:** `GET /v1/me/streak` here. It waits for M5.5. (Closed decision from the user.)
- **Yes:** a session may be dated before `startedOn`. Reading dates are edited in M5.4; the session does not change them.
- **Yes:** `GET` list uses cursor pagination like the rest of the API, over all readings of the book.
- **Yes:** `DELETE` returns 204. The client refetches what it shows.

## Risks

| Risk | Mitigation |
| --- | --- |
| Two sessions logged at once for one book | The `UserBook` row lock serializes writes; the ledger runs inside the transaction. |
| A mid-chain edit leaves a wrong `from` | Full recompute of the reading's sessions after every write, covered by unit tests. |
| `hasSessions` now true changes lifecycle outcomes | Lifecycle unit tests already cover `hasSessions`; an integration test covers READING to WANT_TO_READ with a session. |

## What is **not** in this spec

- Log progress modal, per-book `progressStyle`, finish dialog.
- Sessions tab, reading history endpoints, reading date edits.
- `GET /v1/me/streak` and the Home streak block.
- Stats built on sessions.
- Rewriting past sessions after an edition change.
