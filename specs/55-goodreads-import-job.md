# SPEC 55 — Goodreads import job and IMPORT_FINISHED notification (M11.3)

> **Status:** Implemented
> **Depends on:** SPEC 54 (import tables and endpoints), SPEC 53 (parser and mapper), SPEC 49 (job queue and cron tick), SPEC 48 (notifications), SPEC 20 (add to library), SPEC 34 (reviews)
> **Date:** 2026-12-12
> **Objective:** When a user confirms the shelf mapping, a background job imports every stored row into the user's library (matching books on Open Library, sending doubtful rows to review), survives a sleeping API, and notifies the user when it is done.

## Why this spec exists

SPEC 54 stores a job with one `PENDING` item per CSV row and stops at `QUEUED`. This spec adds the worker that turns those items into library books, plus the notification. The screens (M11.4) and the review resolve endpoints (M11.4) come later and read what this job writes.

## Scope

**In:**

- `import.goodreads` job handler: claim, process `PENDING` items in batches of 20, update counters and heartbeat, finish, notify.
- Enqueue from `PUT /v1/imports/{id}/mapping` after the job is `QUEUED`.
- Resume: a tick task re-enqueues `QUEUED` or `RUNNING` jobs with no heartbeat in 5 minutes.
- Column `ImportJob.heartbeatAt` (forward-only migration). `ImportItem.userBookId` stays a plain column, no foreign key.
- Pure domain classes: `BookMatcher` (strict match rule) and `ImportRowPlanner` (row + mapping → library plan: status, readings, rating, review, tags).
- `LibraryImportService` exported by the `library` module: adds one imported book with its readings, rating, private review and tags. `imports` calls only this service and `CatalogService`.
- `IMPORT_FINISHED` notification through an `import.finished` event and `NotificationsListener` (`actorId` null, `data { importId }`).
- Env var `IMPORT_ROW_INTERVAL_MS` (default 1000) so tests and e2e run without the pause. Added to `.env.example`.
- Integration tests (real Postgres, fake `CatalogProvider`, in-memory queue) and e2e through `page.request`.
- Docs: ARCHITECTURE (§5 `heartbeatAt`, §7 enqueue note and "Not built yet", §9 job row, §7 notifications paragraph), ROADMAP tick, spec status.

**Out of scope (for future specs):**

- `GET /v1/imports/{id}/items` and `POST .../resolve` (M11.4).
- Any screen of S15 and any `apps/web` change (M11.4). No new UI strings.
- Tag color picker. Imported tags use one default color (`SLATE`).
- Cleanup of finished import items older than 30 days. ARCHITECTURE §9 attaches it to M11, but the review list lifetime is a UI decision; it moves to M11.4 and §9 is updated here to say so.
- Cancelling a running job, export (M11.5).
- Web Push for the notification (F1.5).

## Data model

```prisma
model ImportJob {
  // ... SPEC 54 fields ...
  heartbeatAt DateTime? @db.Timestamptz(3) // set by the worker after every row; null until claimed
}
```

No new tables or enums. Item `message` codes written by this spec (strings, not an enum): `ALREADY_IN_LIBRARY` (item `SKIPPED`), `NO_MATCH`, `PROVIDER_UNAVAILABLE`, `IMPORT_ERROR` (item `NEEDS_REVIEW`), `RATING_IGNORED`, `TAGS_TRUNCATED` (item `IMPORTED`, informational).

```ts
// apps/api/src/modules/imports/domain/book-matcher.ts
export type MatchCandidate = { olWorkKey: string; title: string; authors: string[] };
// strict rule, see Rules
BookMatcher.pick(row: { title: string; author: string }, candidates: MatchCandidate[]): MatchCandidate | null;
searchQuery(row: { title: string; author: string }): string; // title without its (Series, #n) tail, then the author

// apps/api/src/modules/imports/domain/import-row-planner.ts
export type ImportPlan = {
  status: BookStatus;
  readings: Array<{ finishedOn: LocalDate | null }>; // READ only: oldest first; the last one carries the date
  rating: number | null; // 0-100, only for READ and ABANDONED
  review: string | null; // only for READ and ABANDONED
  tags: string[];
  notes: Array<'RATING_IGNORED'>;
};
ImportRowPlanner.plan(row: GoodreadsRow, mapping: ShelfMapping, today: LocalDate): ImportPlan;
```

Job payload: `{ importJobId: string }`, queue name `import.goodreads`, `singletonKey` `import:<importJobId>`.

Event: `import.finished` with `{ userId, importJobId }`, in `apps/api/src/common/events/import-events.ts`, emitted after the commit that sets `COMPLETED`.

## Rules

**Claim.** The handler runs one atomic update: set `RUNNING` and `heartbeatAt = now` where the job is `QUEUED`, or is `RUNNING` with `heartbeatAt` older than 5 minutes. No row updated means another worker owns it or it is done: return without error.

**Row loop.** Read the next 20 `PENDING` items ordered by `rowIndex`, repeat until none. After each row, in one transaction: write the item result, update `processedRows`, `importedCount`, `needsReviewCount` and `heartbeatAt`. A restart therefore continues from the first `PENDING` item. Between two rows the worker waits `IMPORT_ROW_INTERVAL_MS` (about one Open Library request per second; a cached or ISBN-less row still waits, to keep the rule simple).

**Counters.** `totalRows` is fixed at upload (SPEC 54). `processedRows` counts items that left `PENDING` during the job. `importedCount` counts `IMPORTED`. `needsReviewCount` counts `NEEDS_REVIEW`. An `ALREADY_IN_LIBRARY` item is `SKIPPED`: it counts in `processedRows` and in the `skippedCount` of the DTO, not in `importedCount`.

**Matching, per row** (stop at the first hit):

1. `isbn13`, then `isbn10`: `CatalogProvider.getEditionByIsbn`. A hit gives the work and the edition to save. An ISBN hit is always accepted.
2. Title + author search (`searchWorks`, first page). `BookMatcher.pick` accepts the top result only when **strict**: the normalized title equals (lowercase, no diacritics, trailing `(Series, #n)` removed, subtitle after `:` ignored) and the last word of the first Goodreads author equals the last word of any author of the result. Otherwise null.
3. No hit: item `NEEDS_REVIEW`, message `NO_MATCH`.

**Provider failure.** A provider error on a row is retried twice in the handler with a 5 s pause. Still failing: item `NEEDS_REVIEW`, message `PROVIDER_UNAVAILABLE`, and the job goes on. An unexpected exception on one row: item `NEEDS_REVIEW`, message `IMPORT_ERROR`, logged, job goes on. The job becomes `FAILED` (with `error`) only when the mapping is missing or the user is gone.

**Plan** (`ImportRowPlanner`, uses `ShelfMapper.resolve` and `ratingToScore`):

- Status and tags come from `ShelfMapper.resolve(row, mapping)`.
- `READ`: `readCount` finished readings, at least 1, at most 20. The earlier ones have no dates; the last has `finishedOn = dateRead ?? dateAdded`, dropped when after today. `READING`, `ABANDONED`, `WANT_TO_READ`: the same readings as a normal add (`ReadingLifecycle.add`).
- `rating = ratingToScore(row.rating)` and `review = row.review` (trimmed, cut to `REVIEW_BODY_MAX`) only for `READ` and `ABANDONED`. For `READING` or `WANT_TO_READ` with a rating, the rating and review are dropped and the item message is `RATING_IGNORED`.
- The review is saved `PRIVATE`, `containsSpoilers` null.
- Tags: each tag name is found case-insensitively among the user's tags or created with color `SLATE`. At `TAGS_PER_USER_MAX` the remaining names are skipped and the item message is `TAGS_TRUNCATED`.
- A book already in the user's library (active or archived): nothing is written, item `SKIPPED`, message `ALREADY_IN_LIBRARY`.

**Library write.** `LibraryImportService.addImportedBook(user, { workRef, editionRef?, plan })` saves the catalog rows (`CatalogService.saveForLibrary`), then creates the `UserBook`, readings, rating, review and tag links in one transaction, and emits `library.changed` once per call (as `LibraryService.add` does). The job writes `ImportItem.userBookId` with the result. Open Library works are persisted only here, when the user adds a book (CLAUDE.md rule).

**Finish.** When no `PENDING` item is left, one guarded update sets `COMPLETED`, `finishedAt` and clears nothing else. Only the call that makes that change emits `import.finished`, so a second worker or a retry never sends a second notification. `NotificationsListener` writes `IMPORT_FINISHED` for the user. A notification error is logged and never fails the job.

**Enqueue and resume.** `PUT mapping` enqueues after the `QUEUED` update commits. If the enqueue throws, the job stays `QUEUED` and the request still answers 200; the tick picks it up. `ImportsTickTask` (registered in `TICK_TASKS`) enqueues every job that is `QUEUED` or `RUNNING` with `coalesce(heartbeatAt, updatedAt)` older than 5 minutes, with the same `singletonKey`.

## Implementation plan

1. **Contract and migration.** `heartbeatAt` column and migration `*_import_job_heartbeat`; `IMPORT_FINISHED` event constants in `common/events/import-events.ts`; `IMPORT_ROW_INTERVAL_MS` in the env schema and `.env.example`. Schema integration test update.
2. **Domain.** `book-matcher.ts` and `import-row-planner.ts` with unit tests (title normalization cases, series suffix, author surname, read count 1 / 3 / 40, dates in the future, rating with READING, tags, over-long review).
3. **Library side.** `LibraryImportService` (exported by `LibraryModule`) and the tag find-or-create it needs, with integration tests: READ with 3 reads, rating and review, tags, `ALREADY_IN_LIBRARY` for active and archived, atomic rollback.
4. **Repository.** Import repository methods (Prisma only): `claim`, `nextPending(jobId, 20)`, `recordRow` (item + counters + heartbeat in one transaction), `complete` (guarded), `fail`, `findStale`. Integration tests for the claim race and the guarded completion.
5. **Job.** `ImportGoodreadsJob` (registers the worker like `MaintenanceCleanupJob`), `ImportRunner` service (claim, loop, matching, planner, library write, pacing through an injectable sleeper). Integration tests with the fake provider.
6. **Enqueue and tick.** `ImportsService.confirmMapping` enqueues; `ImportsTickTask` registered in `CronModule` providers. Integration tests, including enqueue failure and the stale rule.
7. **Notification.** `NotificationsListener` handles `import.finished`; draft function `importFinishedDraft` in `notification-drafts.ts`. Unit and integration tests.
8. **Docs.** ARCHITECTURE, ROADMAP tick, spec status.
9. **e2e.** `apps/e2e/tests/imports-job.spec.ts` through `page.request`, helper additions in `support/imports-api.ts`, catalog data in `support/fake-open-library.mjs`, `IMPORT_ROW_INTERVAL_MS=0` for the e2e API. Run only the new files.

Each step leaves the system green and is committed on its own.

## Acceptance criteria

Job run (fixture `goodreads-export.csv`, 10 rows, fake provider with matches for most rows):

- [ ] After `PUT mapping`, the job reaches `COMPLETED`; `processedRows` equals `totalRows`, and `importedCount + needsReviewCount + ALREADY_IN_LIBRARY items` equals `totalRows`.
- [ ] A row with an ISBN13 hit becomes a `UserBook` with the shelf status, no title search is made for it.
- [ ] A row with no ISBN and a strict title and author match is imported through the search.
- [ ] A row whose top search result has another author, or a different title, is `NEEDS_REVIEW` with `NO_MATCH` and creates no `UserBook` and no catalog row.
- [ ] A `READ` row with `readCount` 3 creates 3 finished readings; only the last has `finishedOn` (`dateRead`, else `dateAdded`); a future date is dropped.
- [ ] Rating 4 stars is stored as 80. A rated `WANT_TO_READ` row is imported with no rating and message `RATING_IGNORED`.
- [ ] A review is stored `PRIVATE` with `containsSpoilers` null; it is not stored for `WANT_TO_READ` or `READING`.
- [ ] Custom shelves mapped to `TAG` create tags with color `SLATE` and link them; an existing tag with the same name in other case is reused; at the tag limit the book is still imported with `TAGS_TRUNCATED`.
- [ ] A book already in the library (active or archived) is `SKIPPED` with `ALREADY_IN_LIBRARY` and is not changed.
- [ ] `ImportItem.userBookId` is set for every `IMPORTED` item and null for the others.
- [ ] A provider error on one row, after two retries, makes that item `NEEDS_REVIEW` with `PROVIDER_UNAVAILABLE`; the other rows are still imported.
- [ ] An exception on one row makes that item `NEEDS_REVIEW` with `IMPORT_ERROR`; the job still completes.
- [ ] A job with a null mapping ends `FAILED` with `error` set and sends no notification.
- [ ] Open Library works and editions are saved only for imported books, never for `NEEDS_REVIEW` rows.

Resume and concurrency:

- [ ] Stopping the worker after 4 rows and running it again imports the other rows only: no duplicate `UserBook`, counters correct.
- [ ] Two workers started on the same job: one claims it, the other returns; every item is processed once.
- [ ] The tick enqueues a `RUNNING` job with a heartbeat older than 5 minutes and a `QUEUED` job older than 5 minutes; it does not enqueue a fresh one, `COMPLETED`, `FAILED` or `AWAITING_MAPPING`.
- [ ] If the enqueue in `PUT mapping` fails, the call answers 200, the job is `QUEUED`, and the tick starts it.
- [ ] `heartbeatAt` is updated after each row.

Notification:

- [ ] On completion the user gets one `IMPORT_FINISHED` notification with `data { importId }` and `actorId` null. A retry or a second worker after completion creates none.
- [ ] A `FAILED` job creates none.
- [ ] A listener error does not change the job status.

Access and API:

- [ ] `GET /v1/imports/{id}` shows the live counters during the run and `COMPLETED`, `finishedAt` after it (same DTO as SPEC 54).
- [ ] Another user's library, tags and notifications are never touched by a job.
- [ ] `IMPORT_ROW_INTERVAL_MS` is validated (integer, 0 or more) and listed in `.env.example`.
- [ ] `pnpm lint && pnpm typecheck && pnpm test` pass.

### UI states

N/A: no screen or component changes. S15 is built in M11.4.

### Tests that must pass

- Unit: `book-matcher.test.ts`, `import-row-planner.test.ts`, `import-events` and notification draft tests.
- Integration: `import-runner.integration.test.ts`, `imports.tick-task.integration.test.ts`, `imports.enqueue.integration.test.ts`, `library-import.service.integration.test.ts`, `notifications.integration.test.ts` (new type), Prisma schema test.
- e2e: `apps/e2e/tests/imports-job.spec.ts` through `page.request`: upload the 10-row fixture, confirm the mapping, poll `GET /v1/imports/{id}` until `COMPLETED`, check the library list for imported books and statuses, check `GET /v1/notifications` has `IMPORT_FINISHED`, check a no-match row is not in the library, check another user sees none of it, check a second user cannot read the job (404). No a11y, mobile or Spanish case: no UI and no new strings.

## Decisions

- **Yes:** strict match: normalized title equal and last-name match; ISBN hits always accepted. **No:** loose matching (wrong books in the library) and ISBN-only (too many reviews).
- **Yes:** `READ` rows get `readCount` finished readings, the last one dated, the earlier ones undated; the date is `dateRead`, else `dateAdded`. **No:** one reading only (loses repeat reads).
- **Yes:** a book already in the library is `SKIPPED` with `ALREADY_IN_LIBRARY` and left as it is. **No:** merging rating, review or tags into it; it risks surprising edits.
- **Yes:** imported reviews are `PRIVATE` and tags use `SLATE`. **No:** the account default visibility (could publish old text); a color field (M11.4 owns the picker).
- **Yes:** progress is written after every row in one transaction, with the heartbeat, so a restart loses at most the row in flight. **No:** a counter update once per 20 rows; a sleep mid-batch would redo up to 19 rows.
- **Yes:** pacing is per row (`IMPORT_ROW_INTERVAL_MS`, default 1000). **No:** a limiter inside the Open Library provider; it would slow interactive search for everyone, and the provider's response cache already removes repeated calls.
- **Yes:** claim by one atomic update, so two workers never process one job. **No:** relying on pg-boss `singletonKey` alone; the `short` policy allows one queued and one active job with the same key.
- **Yes:** `import.finished` event and `NotificationsListener`, as for follows (SPEC 48). **No:** `imports` calling `notifications` directly.
- **Yes:** `imports` reaches the library through `LibraryImportService` and the catalog through `CatalogService`. **No:** a new exception to the cross-module rule; none is needed.
- **Yes:** `userBookId` stays without a foreign key. A deleted `UserBook` leaves a stale id on an old item; M11.4 treats it as "not in library". **No:** `onDelete: SetNull` now; it adds a migration for a case no screen reads yet.
- **Yes:** cleanup of old import items is deferred to M11.4. **No:** deleting items here; the review list lifetime is a product decision.
- **Yes:** the job is `FAILED` only for a missing mapping or user. **No:** failing the job on a row error; one bad row must not lose 4999 good ones.

## Risks

| Risk | Mitigation |
| --- | --- |
| A row makes 2 to 4 Open Library requests, so one row per second can exceed the 1 request per second guideline | Provider responses are cached in Postgres; ISBN hits skip the search; if Open Library throttles, rows go to `NEEDS_REVIEW` with `PROVIDER_UNAVAILABLE` instead of failing the job. Review the rate on the hand test |
| Render sleeps mid-job | Per-row progress and heartbeat; the hourly tick re-enqueues stale jobs; the claim is atomic |
| Two workers process one job after a stale claim | The claim update is atomic; `recordRow` writes only a `PENDING` item, so a late worker cannot overwrite a result |
| `import.finished` sent twice | Only the guarded `RUNNING` to `COMPLETED` update emits it |
| 5000-row import takes about 85 minutes and pg-boss job expiry cuts it | The handler is resumable; the tick restarts it from the first `PENDING` item. Implementation checks the pg-boss expiry setting and records it in the PR |
| Free tier: many small transactions | One short transaction per row at one row per second is negligible next to the Open Library call |

## What is **not** in this spec

- Review list endpoints, resolve, and every S15 screen.
- Tag color picker, cleanup of old items, export, Web Push.
- Any change to the upload or mapping contract of SPEC 54, apart from the enqueue after `PUT mapping`.

Each one, if it lands, goes in its own spec.
