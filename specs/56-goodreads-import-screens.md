# SPEC 56 — Goodreads import screens, review list and old-item cleanup (M11.4)

> **Status:** Implemented
> **Depends on:** SPEC 55 (import job), SPEC 54 (upload and mapping endpoints), SPEC 53 (parser and mapper), SPEC 50 (manual books), SPEC 49 (maintenance cleanup), SPEC 48 (notifications)
> **Date:** 2026-12-12
> **Objective:** A user can import their Goodreads library from the screen `/import` (upload, map shelves, watch progress, resolve unmatched books), and old import items are deleted after 30 days.

## Why this spec exists

SPEC 54 and SPEC 55 built the import without any screen. Two things are still missing for a screen. No endpoint finds the user's current job, so leaving the page loses it. No endpoint lists or resolves the rows the job could not match.

## Scope

**In:**

- Screen S15 at `/import`, four steps: instructions and upload, map shelves, progress, summary and review list.
- Tag color per shelf in the mapping, applied to tags the import creates.
- `GET /v1/imports/latest`, `GET /v1/imports/{id}/items`, `POST /v1/imports/{id}/items/{itemId}/resolve`.
- "Find the right book" (search dialog) and "Keep as manual book".
- Step in `maintenance.cleanup` that deletes the items of jobs finished more than 30 days ago.
- Entry points: Settings → Data, onboarding step 8, Home empty state, the `IMPORT_FINISHED` notification.
- EN and ES strings, unit, integration and e2e tests, docs (ARCHITECTURE §7 and §9, DESIGN S1, S12, S15, onboarding; ROADMAP tick).

**Out of scope (for future specs):**

- A "Don't import" option for a shelf.
- Cancelling or deleting a running job, import history.
- Listing imported or skipped rows. Only rows that need review are listed.
- Dismissing a review row without adding the book.
- Export (M11.5), Web Push (F1.5).

## Data model

No Prisma change and no migration.

```ts
// packages/shared/src/imports.ts
// TAG gains an optional color. Without it the tag is SLATE.
export type ShelfTargetDto =
  | { kind: 'STATUS'; status: BookStatus }
  | { kind: 'TAG'; color?: TagColor };

// ImportJobDto gains:
//   reviewExpired: boolean  // true when a finished job has no items left (cleanup ran)

export type LatestImportResponse = { job: ImportJobDto | null };

export type ImportReviewItem = {
  id: string;
  title: string;
  author: string;
  isbn: string | null; // isbn13, else isbn10
  shelf: string; // exclusive shelf as written in the file
  reason: 'NO_MATCH' | 'PROVIDER_UNAVAILABLE' | 'IMPORT_ERROR';
};

export type ImportItemsQuery = { status: 'NEEDS_REVIEW'; cursor?: string; limit?: number }; // limit 1-50, default 20
export type ImportItemsResponse = { items: ImportReviewItem[]; nextCursor: string | null };

export type ResolveImportItemBody = { action: 'PICK'; workRef: string } | { action: 'MANUAL' };
export type ResolveImportItemResponse = {
  outcome: 'ADDED' | 'ALREADY_IN_LIBRARY';
  job: ImportJobDto;
};
```

New error codes: `IMPORT_ITEM_NOT_FOUND` (404), `IMPORT_NOT_FINISHED` (409), `IMPORT_ITEM_ALREADY_RESOLVED` (409).

`ImportPlan.tags` and `ImportedBook.tags` become `Array<{ name: string; color: TagColor }>`.

## Rules

**Latest job.** The user's job with the newest `createdAt`, or `null`. The route is declared before `:id`.

**Items.** Only `status=NEEDS_REVIEW` is accepted. Order is `rowIndex`, the cursor is the last `rowIndex`. A job of another user is 404 `IMPORT_NOT_FOUND`.

**Resolve.** Allowed only when the job is `COMPLETED`, else 409 `IMPORT_NOT_FINISHED`.

1. Claim the item with one atomic update from `NEEDS_REVIEW` to `RESOLVED`. No row updated: 404 `IMPORT_ITEM_NOT_FOUND` when the item does not exist in this job, else 409 `IMPORT_ITEM_ALREADY_RESOLVED`.
2. Build the plan with `ImportRowPlanner`, the stored mapping and the user's local date.
3. `PICK`: `LibraryImportService.addImportedBook` with `workRef`.
4. `MANUAL`: `ManualBookService.createManualBook` with the row's title, author, ISBN and page count, then `addImportedBook` with the new work. A row with no author uses "Unknown author". An invalid or taken ISBN is left out and the book is still created. The book is private and pending review, as any manual book.
5. Success: store `userBookId`, set `importedCount + 1` and `needsReviewCount - 1`. A book already in the library keeps the item `RESOLVED`, adds no `importedCount`, and answers `ALREADY_IN_LIBRARY`.
6. Any failure after the claim puts the item back to `NEEDS_REVIEW` and returns the error.

**Cleanup.** `maintenance.cleanup` gets a fourth independent step: delete the `ImportItem` rows of jobs that are `COMPLETED` or `FAILED` with `finishedAt` older than 30 days. The job row and its counters stay. `maintenance` calls a method of the exported `ImportsService`.

**Tag colors.** A tag that already exists keeps its color. Two shelves with one tag name: the first color wins.

## Screen: `/import`

In the `(app)` shell, signed-in users only, at most 760 px wide. Header: "Import from Goodreads", "Step N of 4", a brass progress line, a serif title and one sentence. The step comes from the latest job:

| Latest job | Step |
| --- | --- |
| none, or "Import another file" pressed | 1 Upload |
| `AWAITING_MAPPING` | 2 Map shelves |
| `QUEUED`, `RUNNING` | 3 Progress |
| `COMPLETED` | 4 Summary |
| `FAILED` | 1 Upload, with a "The last import failed" message |

**Loading:** skeleton of the header and a block. **Error** (latest job fails to load): message and "Try again".

1. **Upload.** Four numbered instructions, then a drop zone with a labelled, keyboard-reachable file input. A picked file uploads at once. A file that is not `.csv` or is over 5 MB shows an inline error and is not sent. While uploading the zone is busy and disabled. `IMPORT_FILE_INVALID`, `IMPORT_FILE_TOO_LARGE`, `IMPORT_TOO_MANY_ROWS` and any other failure show inline. `IMPORT_IN_PROGRESS` reloads the latest job.
2. **Map shelves.** "{books} books · {shelves} shelves". One row per shelf: name, book count, "exclusive shelf" when it is one, and a select: Reading, Read, Want to read, Abandoned, Tag. A Tag row shows the eight tag color swatches (default Slate). Note: ratings, read dates and read counts come along; a tag you already have keeps its color. Buttons: "Back" (to step 1, a new upload replaces the job) and "Start import". A save error shows inline and keeps the choices.
3. **Progress.** "{done} of {total} books" and a progress bar with an accessible value. The job is polled every 3 s. "You can leave this page. We'll notify you when it's done." and "Go to Home". A failed poll keeps the last numbers.
4. **Summary.** Cards "Imported" and "Need review", plus "{n} rows skipped" when above 0. Review list, 20 at a time with "Load more": title, author, ISBN, shelf, "Find the right book" and "Keep as manual book". Rows with `PROVIDER_UNAVAILABLE` say the catalog did not answer. Buttons: "Go to library" and "Import another file".
   - Nothing to review: "Everything is matched. Your library is ready."
   - `reviewExpired`: "The review list is deleted 30 days after an import."
   - List loading: row skeletons. List error: message and "Try again".
   - Resolving: the row's buttons are disabled. Success removes the row, updates the cards, shows a toast and moves focus to the next row. `ALREADY_IN_LIBRARY` removes the row with its own toast. An error keeps the row and shows an error toast.

**Find the right book.** A dialog with a search field prefilled with the title (without the series tail), results as radio choices from the existing book search (at least 3 characters), and "Add this book", disabled until one is chosen. Loading, no results and error states.

**Entry points.**

- Settings → Data: heading "Import from Goodreads" with one line and a link to `/import`.
- Onboarding step 8: primary "Import my library" finishes onboarding and opens `/import`. "Skip" stays. The "not available yet" line goes.
- Home empty state: secondary button "Import from Goodreads".
- `IMPORT_FINISHED` notification: opens `/import`.

## Implementation plan

1. **Contract.** Shared schemas, types and error codes, with unit tests.
2. **Tag colors.** Mapper, planner, `LibraryImportService` and `TagsService.findOrCreateByNames` take a color per tag.
3. **Read endpoints.** `latest`, `items`, `reviewExpired`. Integration tests.
4. **Resolve endpoint.** Export `ManualBookService` from `catalog`; service and repository methods. Integration tests.
5. **Cleanup.** Repository delete, `ImportsService` method, fourth maintenance step. Integration and unit tests.
6. **Screen, steps 1 to 3.** `apps/web/src/features/import/`, route, strings, component tests.
7. **Screen, step 4.** Summary, review list, search dialog, component tests.
8. **Entry points.** Settings Data, onboarding, Home, notification, their tests.
9. **Docs.** ARCHITECTURE, DESIGN, ROADMAP tick, spec status.
10. **e2e.** See "Tests that must pass".

Each step leaves the system green and is committed on its own.

## Acceptance criteria

API:

- [x] `GET /v1/imports/latest` returns the newest job of the session user, `{ job: null }` with none, 401 without a session, never another user's job.
- [x] `GET /v1/imports/{id}/items?status=NEEDS_REVIEW` returns only that job's review rows in row order with a working cursor; 404 for another user; 401 without a session; 400 for another status.
- [x] `PICK` adds the chosen work with the row's status, readings, rating, private review and tags, and moves both counters.
- [x] `MANUAL` creates a private pending manual book and adds it the same way; a taken or invalid ISBN still creates the book; a failure leaves the row `NEEDS_REVIEW`.
- [x] A second resolve of one item, also in parallel, adds one book and answers 409.
- [x] Resolve on a job that is not `COMPLETED` is 409; on another user's job 404; without a session 401.
- [x] A mapping with a tag color creates the tag with that color; without a color, Slate; an existing tag keeps its color.
- [x] Cleanup deletes the items of jobs finished more than 30 days ago only; the job row stays and reports `reviewExpired` true; running jobs keep their items; a failure of another cleanup step does not stop it.

Screen:

- [x] A user uploads the fixture, changes one shelf to a tag with a color, starts the import and reaches the summary without reloading.
- [x] Reloading `/import` during and after a job shows the same job and step.
- [x] A non-CSV file and a CSV without the required columns each show an inline error.
- [x] Both review actions remove the row, update the cards, and the book shows in the library.
- [x] Each entry point opens `/import`.
- [x] A visitor without a session is sent to sign in.
- [x] All new strings exist in EN and ES.
- [x] `pnpm lint && pnpm typecheck && pnpm test` and `pnpm test:e2e` pass.

### UI states: `/import`

- [x] **Normal:** each of the four steps renders with real data.
- [x] **Loading:** skeletons for the page and the review list; busy state while uploading and resolving.
- [x] **Empty:** step 1 with no job; "Everything is matched" with no review rows.
- [x] **Error:** latest job, upload, mapping save, review list, search and resolve errors, each with a way to retry.
- [x] **Light theme:** legible, tokens only.
- [x] **Dark theme:** legible, tokens only.
- [x] **Mobile:** no horizontal scroll at phone width; shelf rows and review rows stack.
- [x] **Desktop:** content up to 760 px.

### Tests that must pass

- Unit and component: shared imports schema, `shelf-mapper`, `import-row-planner`, maintenance service, `describe-notification`, `HomeContent`, onboarding step 8, new `features/import` tests.
- Integration: `imports.integration.test.ts`, `imports.resolve.integration.test.ts`, `library-import.service.integration.test.ts`, maintenance cleanup of items.
- e2e: `apps/e2e/tests/imports-screens.spec.ts` (upload to summary, both review actions, bad file, reload, entry points from Settings Data and the notification, another user sees their own empty step 1, visitor redirected, resolve 401 and 404 through `page.request`, Spanish copy), `imports-screens.mobile.spec.ts`, an `/import` case in `a11y.spec.ts` (light and dark), and the updated onboarding spec.

## Decisions

- **Yes:** standalone `/import` with `GET /v1/imports/latest`. **No:** a page inside Settings, or a job id in the URL only; leaving the page would lose the job.
- **Yes:** cleanup deletes every item of an old finished job. **No:** keeping unresolved rows forever.
- **Yes:** "Find the right book" is a dialog on the page, so the row's Goodreads data applies. **No:** going to the Search page as the prototype does; the data would be lost.
- **No:** a "Don't import" option. The prototype has it, DESIGN.md does not.
- **Yes:** a picked file uploads at once and opens step 2. **No:** the prototype's file card with "Continue"; its counts need the upload anyway.
- **Yes:** the notification opens `/import`. SPEC 48 pointed it at Settings → Data because this screen did not exist.
- **Yes:** `reviewExpired` is derived from the item count. **No:** a new column.
- **Yes:** resolve claims the item first, so a double click adds one book.

## Risks

| Risk | Mitigation |
| --- | --- |
| A manual book is created and adding it to the library then fails | Item goes back to `NEEDS_REVIEW`. The orphan is private; an admin can reject it. |
| The process dies between claim and add | The row stays `RESOLVED` without a book and leaves the list. Rare; the user can add the book by search. |
| After cleanup `skippedCount` reads 0 | The summary hides the skipped line when `reviewExpired`. |

## What is **not** in this spec

- "Don't import" per shelf, cancelling a job, import history.
- Lists of imported or skipped rows, dismissing a review row.
- Export, Web Push.

Each one, if it lands, goes in its own spec.
