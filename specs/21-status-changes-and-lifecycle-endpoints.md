# SPEC 21 — Status changes and lifecycle endpoints (M4.3)

> **Status:** Implemented
> **Depends on:** SPEC 03, SPEC 06, SPEC 12, SPEC 19, SPEC 20
> **Date:** 2026-12-08
> **Objective:** Let a signed-in user change the status of a book in their library, through the API and through the status dropdown on the search, work and series pages.

## Why this spec exists

SPEC 19 added `ReadingLifecycle`, which decides every status and reading change. SPEC 20 added the first library write and left the status dropdown disabled. Nothing calls the lifecycle for a saved book yet.

This is also the first write that reads stored state before it changes it. Two requests for one book can overlap, so this spec locks the row.

## Scope

**In:**

- `PATCH /v1/library/{id}` with `status` only.
- `POST /v1/library/{id}/finish`, `/reread`, `/abandon`, `/resume` and `/start-over`.
- Shared contract: the `PATCH` body schema, the `{id}` schema and the `INVALID_TRANSITION` error code.
- `reading` module: load the readings of a book and apply the lifecycle changes.
- A row lock on `UserBook` for every status change and action.
- Web: an enabled status dropdown on S2, S3 and S6, with pending, success and failure behavior.
- The S5 badges and the S6 count follow a change through the cached data.
- EN and ES strings, and tests.
- Doc updates: `ARCHITECTURE.md` §8, `docs/DESIGN.md` (Add-to-library control), a pointer note in SPEC 20, and `ROADMAP.md` (tick M4.3).

**Out of scope (for future specs):**

- `rating`, edition, hidden and annotation visibility in `PATCH /v1/library/{id}` (M5, M6).
- Any web use of the five action endpoints. "Start over" gets its UI with S8 (M5.4).
- A confirm dialog before a change.
- The finish dialog and the brass shimmer (M5.3).
- The library screen S7 and its quick menu (M4.4).
- `GET /v1/library/{id}` and `GET /v1/library/{id}/readings`, and date edits (M5.4).
- `ReadingSession` and `suggestFinish` (M5.2).
- Archive, restore and delete (M4.6).
- A status control on S5 or in the top-bar quick results.
- Playwright e2e for these screens.

## Data model

No migration. The tables come from SPEC 19.

### Shared contract

```ts
// packages/shared/src/library.ts
export const userBookIdSchema = z.string().uuid(); // the {id} of the routes
export const updateLibraryBodySchema = z.object({
  status: bookStatusSchema,
});
export type UpdateLibraryBody = z.infer<typeof updateLibraryBodySchema>;
```

Every endpoint in this spec returns `libraryStatusSchema` (`userBookId`, `status`, `readCount`, `editionRef`). No new response schema.

New error code in `packages/shared/src/problem.ts`:

| Code | Status | When |
| --- | --- | --- |
| `INVALID_TRANSITION` | 409 | A named action runs on a book whose status does not allow it |

### Endpoints

| Method and path | Body | Allowed from | Result |
| --- | --- | --- | --- |
| `PATCH /v1/library/{id}` | `{ status }` | Any status | Target status |
| `POST /v1/library/{id}/finish` | None | `READING` | `READ` |
| `POST /v1/library/{id}/abandon` | None | `READING` | `ABANDONED` |
| `POST /v1/library/{id}/resume` | None | `ABANDONED` | `READING` |
| `POST /v1/library/{id}/start-over` | None | `ABANDONED` | `READING` |
| `POST /v1/library/{id}/reread` | None | `READ` | `READING` |

- `{id}` is the `UserBook` id.
- Guards: `SessionGuard`, `UserThrottlerGuard` and the global `OriginGuard`. All six routes use the `writes` bucket.
- Success is `200` for all six, also for the `POST` routes.
- A `PATCH` to the current status returns `200` and writes nothing.
- The reading changes are the ones in SPEC 19. This spec adds no lifecycle rule.
- "Today" is the date in `User.timeZone`.
- There is no `start` endpoint. `PATCH` to `READING` covers it.

Errors:

| Case | Answer |
| --- | --- |
| No session | `401 UNAUTHENTICATED` |
| Missing or wrong `Origin` | `403 ORIGIN_NOT_ALLOWED` |
| `{id}` is not a UUID, or the `PATCH` body is invalid | `400 VALIDATION_ERROR` |
| No such book, another user's book, or an archived book | `404 NOT_FOUND` |
| Named action from a wrong status | `409 INVALID_TRANSITION` |
| `ReadingLifecycle` reports `INCONSISTENT_STATE` | `500 INTERNAL_ERROR`, logged with the `userBookId` |
| Over the rate limit | `429 RATE_LIMITED` |

### Write flow

All of it runs in one transaction.

1. `LibraryRepository` locks the row with `SELECT ... FOR UPDATE`, filtered by `id`, `userId` and `archivedAt IS NULL`. No row gives `404`.
2. `ReadingService` loads the readings of the book and builds the `LibraryState`. `hasSessions` is `false` for every reading until M5.2.
3. `ReadingService` calls `ReadingLifecycle` and applies `CREATE_READING`, `UPDATE_READING` and `DELETE_READING` in order. A reading is identified by (`userBookId`, `number`).
4. `ReadingService` returns the new status. `LibraryService` writes it to `UserBook.status`.
5. A `ReadingLifecycleError` rolls the transaction back.

Before the commit, still under the lock, the service builds the response with the finished-reading count and the saved edition ref.

Module ownership does not change: `library` writes `UserBook`, and `reading` writes `Reading`.

### Web behavior

- `features/library/use-change-status.ts`: the mutation. It calls `PATCH` with no optimistic update.
- `LibraryControl` passes `onChange` to `AddToLibraryButton`. Picking the current status sends no request.
- `AddToLibraryButton` loses the `statusDisabled` prop if nothing else uses it.
- **Pending:** the dropdown is disabled, `aria-busy` is set, and it still shows the old status.
- **Success:** toast "Status changed to {status}" (ES: "Estado cambiado a «{status}»"). `library-cache.ts` writes the response into every cached search, work, author and series view whose `libraryStatus.userBookId` matches. Those queries are marked stale without an immediate refetch. A request that is already running gets the same patch when it ends.
- **Failure:** a toast, and the dropdown works again with the old status.
- **Focus:** the keyboard focus returns to the dropdown after a success or a failure, unless the user moved elsewhere. After `NOT_FOUND`, when the add button replaces the dropdown, the focus moves to that button. The page does not scroll.
- **"×N":** it follows the `readCount` of the response.

| Failure | Toast (EN) | Toast (ES) |
| --- | --- | --- |
| `NOT_FOUND` | "This book is no longer in your library" (catalog queries also refetch) | "Este libro ya no está en tu biblioteca" |
| `RATE_LIMITED` | the existing `common.rateLimited` | the same key |
| Anything else | "We could not change the status. Try again." | "No pudimos cambiar el estado. Inténtalo de nuevo." |

## Implementation plan

1. Add `updateLibraryBodySchema`, `INVALID_TRANSITION` and their tests in `packages/shared`. Verify: `pnpm typecheck && pnpm test`.
2. Add to `ReadingRepository` the methods that list, update and delete readings. Add the `ReadingService` method that runs a status change or a named action inside a given transaction, with integration tests. Verify: `pnpm --filter api test`.
3. Add the row lock and the status update to `LibraryRepository`, the write flow to `LibraryService`, and `PATCH /v1/library/{id}`, with HTTP tests. Verify: `pnpm --filter api test`.
4. Add the five action routes to `LibraryController`, with HTTP tests. Add the concurrency tests. Verify: `pnpm --filter api test`.
5. Add the cache patch by `userBookId` to `library-cache.ts`, with tests. Verify: `pnpm --filter web test`.
6. Add `use-change-status.ts`, the EN and ES strings, and wire `LibraryControl`, with component tests. Verify: change a status on S2, S3 and S6 with `pnpm dev`.
7. Update `ARCHITECTURE.md` §8, `docs/DESIGN.md`, the SPEC 20 note and `ROADMAP.md`. Run `pnpm lint && pnpm typecheck && pnpm test`.

Integration tests need Postgres (`docker compose up -d`). Manual checks need `pnpm dev`, network access to Open Library and an onboarded session.

## Acceptance criteria

Status change:

- [x] `PATCH` returns `200` for each of the 16 pairs of current and target status.
- [x] After a `PATCH`, the stored status and readings match what `ReadingLifecycle.changeStatus` returns, including a created, an updated and a deleted reading.
- [x] A `PATCH` to the current status changes no row, including `updatedAt`.
- [x] A `PATCH` without `status`, or with an unknown status, returns `400`.
- [x] A finish date or start date set by a change is today in the user's time zone, also when it differs from the UTC date.

Actions:

- [x] Each of the five actions succeeds from its allowed status and stores the SPEC 19 reading changes.
- [x] Each action returns `409 INVALID_TRANSITION` from each of the other three statuses and writes nothing.
- [x] `resume` continues the latest reading. `start-over` creates a new one and keeps the old one `ABANDONED`.
- [x] `reread` then `finish` raises `readCount` by one.

Access and errors:

- [x] All six routes return `401` without a session and `403` without a correct `Origin`.
- [x] All six routes return `404` for another user's book, an archived book and an unknown id, and write nothing.
- [x] A malformed `{id}` returns `400`.
- [x] An inconsistent stored state returns `500` and writes nothing.
- [x] All six routes count against the `writes` bucket.

Concurrency:

- [x] Two concurrent `finish` calls on one book give one `200` and one `409`.
- [x] Two concurrent `PATCH` calls with the same target both return `200` and create at most one reading.

Web:

- [x] The dropdown of a saved book is enabled and lists the four statuses, with the current one checked.
- [x] Picking the current status sends no request.
- [x] A change updates the control, the S5 badge and the S6 count from the cache, without a new request.
- [x] Each failure in the table shows its toast in EN and ES, and the dropdown works again.
- [x] The dropdown works with the keyboard only, and focus returns to it after a change.
- [x] No button is nested inside a link.
- [x] New UI strings come from `packages/i18n`, and no component uses a raw hex color.

Docs and checks:

- [x] `ARCHITECTURE.md` §8 describes the six routes and their errors.
- [x] `docs/DESIGN.md` no longer says that the dropdown is disabled.
- [x] SPEC 20 points to this spec.
- [x] M4.3 is ticked in `ROADMAP.md`.
- [x] `pnpm lint && pnpm typecheck && pnpm test` pass.

### UI states: status dropdown on S2, S3 and S6

- [x] **Normal:** a saved book shows its status, and "×N" from 2 finished readings.
- [x] **Loading:** a pending change disables only that dropdown. The page skeletons do not change.
- [x] **Empty:** N/A, the control has no empty state of its own.
- [x] **Error:** a failed change shows a toast and keeps the old status.
- [x] **Light theme:** the dropdown, its menu and "×N" are legible and use tokens.
- [x] **Dark theme:** the dropdown, its menu and "×N" are legible and use tokens.
- [x] **Mobile:** 44px target and no horizontal scroll in EN and ES, with the longest status label.
- [x] **Tablet:** no horizontal scroll, and the dropdown keeps the position that SPEC 20 set.
- [x] **Desktop:** the dropdown keeps the position that SPEC 20 set on each screen.

## Decisions

- **Yes:** `PATCH` for status plus the five action routes. ARCHITECTURE §8 and ROADMAP ask for both.
- **No:** `PATCH` only, or all `PATCH` fields now. The other fields belong to M5 and M6.
- **Yes:** the dropdown calls `PATCH`. From `ABANDONED`, choosing Reading resumes.
- **No:** a "Start over" item in the dropdown. DESIGN puts it in the S8 menu.
- **No:** a confirm dialog for changes that alter reading history. DESIGN shows none, and SPEC 19 keeps history safe.
- **Yes:** no optimistic update, as in SPEC 20. A cold server could roll back a minute later.
- **Yes:** `404` for an archived book. Archived books are hidden everywhere.
- **No:** a `BOOK_ARCHIVED` code.
- **Yes:** `404`, not `403`, for another user's book. The answer does not reveal that the book exists.
- **Yes:** `409 INVALID_TRANSITION` for an action from a wrong status. Client bugs stay visible.
- **No:** `200` when the book already has the resulting status.
- **Yes:** lock the `UserBook` row. The second request sees the new state. No migration is needed.
- **No:** a serializable transaction with retries, or no guard at all.
- **Yes:** the response is `libraryStatus`. The web already knows how to show it.
- **Yes:** the cache is patched by `userBookId`. One book can appear under several refs.

## Risks

| Risk | Mitigation |
| ---- | ---------- |
| `SELECT ... FOR UPDATE` is raw SQL, so a schema rename does not break the build | The query lives in one repository method, uses parameters, and has integration tests |
| A proxy retry repeats a `POST` action that already succeeded | The second request gets `409`. The web only uses `PATCH`, which is safe to repeat |
| A user moves to an earlier time zone, so `finishedOn` can be one day before `startedOn` | Accepted. M5.4 lets the user edit dates |
| A wrong pick in the dropdown changes history, for example Read by mistake | The user picks the old status again. SPEC 19 stops toggles from adding reads |
| M5.2 adds sessions and the service still sends `hasSessions` false | A code comment names M5.2 at the one place that sets it |

## What is **not** in this spec

- Rating, edition, hidden and visibility changes.
- A "Start over" control, a confirm dialog or a finish dialog.
- The library screen, book detail, reading history and date edits.
- Sessions, progress, tags, archive and delete.
