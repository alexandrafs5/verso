# SPEC 54 — Import tables, upload, shelf detection and mapping endpoints (M11.2)

> **Status:** Implemented
> **Depends on:** SPEC 53 (parser and mapper), SPEC 48 (`IMPORT_FINISHED` type, unused until M11.3)
> **Date:** 2026-12-12
> **Objective:** A signed-in user can upload a Goodreads CSV, see its detected shelves with the default mapping, confirm or change the mapping, and read the job status, with every row stored as an `ImportItem`.

## Why this spec exists

M11.3 (the job) and M11.4 (the screens) both need a stored job with parsed rows and a confirmed mapping. This spec builds only that storage and the three HTTP calls that fill it. Nothing is imported into the library here: the job stops at `QUEUED`.

## Scope

**In:**

- Prisma models `ImportJob` and `ImportItem`, enums `ImportSource`, `ImportJobStatus`, `ImportItemStatus`, and one forward-only migration.
- `POST /v1/imports/goodreads` (multipart, field `file`, max 5 MB): parse with `GoodreadsCsvParser`, detect shelves, build the default mapping with `ShelfMapper`, store the job (`AWAITING_MAPPING`) and one item per row.
- `PUT /v1/imports/{id}/mapping`: validate and store the mapping, set the job to `QUEUED`.
- `GET /v1/imports/{id}`: job status, counters, shelves and mapping.
- Pure domain class `ShelfDetector` and `validateMapping` in `apps/api/src/modules/imports/domain/`.
- Zod schemas and new error codes in `packages/shared/src/imports.ts`.
- `imports` Nest module: controller, service, repository.
- New dependencies `multer` and `@types/multer`: Nest `FileInterceptor` needs them for multipart bodies, and the repo has no other upload path. `multer` is already in the lockfile through `@nestjs/platform-express`.
- Integration tests (real Postgres) and e2e through `page.request`.
- Docs: ARCHITECTURE (§5 Imports rows, §6 domain classes, §7 endpoints and "Not built yet"), ROADMAP tick, spec status.

**Out of scope (for future specs):**

- The `import.goodreads` job, enqueueing, `heartbeatAt`, throttling and `IMPORT_FINISHED` (M11.3). `PUT mapping` only sets `QUEUED`.
- `GET /v1/imports/{id}/items` and `POST .../resolve` (M11.3/M11.4).
- Any screen of S15 and any `apps/web` change (M11.4).
- A tag color per shelf. The color picker of S15 step 2 needs a `TAG` target with a color; M11.4 extends the mapping schema then.
- Export (M11.5) and cleanup of old import items (M11.3).
- Cancelling or deleting a job. A new upload replaces an `AWAITING_MAPPING` job; that is the only removal.

## Data model

```prisma
enum ImportSource { GOODREADS }
enum ImportJobStatus { AWAITING_MAPPING QUEUED RUNNING COMPLETED FAILED }
enum ImportItemStatus { PENDING IMPORTED NEEDS_REVIEW RESOLVED SKIPPED }

model ImportJob {
  id               String          @id // UUID v7
  userId           String
  source           ImportSource
  status           ImportJobStatus @default(AWAITING_MAPPING)
  detectedShelves  Json            // DetectedShelf[]
  shelfMapping     Json?           // ShelfMapping, null until PUT mapping
  totalRows        Int             // parsed rows; rows with an error are not counted
  processedRows    Int             @default(0)
  importedCount    Int             @default(0)
  needsReviewCount Int             @default(0)
  error            String?
  finishedAt       DateTime?       @db.Timestamptz(3)
  createdAt        DateTime        @default(now()) @db.Timestamptz(3)
  updatedAt        DateTime        @updatedAt @db.Timestamptz(3)
  user             User            @relation(fields: [userId], references: [id], onDelete: Cascade)
  items            ImportItem[]

  @@index([userId, status])
}

model ImportItem {
  id          String           @id // UUID v7
  importJobId String
  rowIndex    Int              // GoodreadsRow.line (1-based data row)
  raw         Json             // GoodreadsRow, or { line, code } for a parse error
  status      ImportItemStatus @default(PENDING)
  userBookId  String?
  message     String?          // parse error code on a SKIPPED row
  importJob   ImportJob        @relation(fields: [importJobId], references: [id], onDelete: Cascade)

  @@unique([importJobId, rowIndex])
  @@index([importJobId, status])
}
```

`userBookId` is a plain nullable column with no foreign key in this spec. M11.3 decides the relation when it first writes it (a `UserBook` delete must not fail on it).

```ts
// packages/shared/src/imports.ts
export type DetectedShelf = {
  key: string; // shelfKey(name)
  name: string; // first spelling found
  count: number; // rows that carry this shelf
  exclusive: boolean; // true when it appears as an Exclusive Shelf in any row
};
export type ShelfTargetDto = { kind: 'STATUS'; status: BookStatus } | { kind: 'TAG' };
export type ImportMappingBody = { mapping: Record<string, ShelfTargetDto> };
export type ImportJobDto = {
  id: string;
  source: 'GOODREADS';
  status: 'AWAITING_MAPPING' | 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  totalRows: number;
  processedRows: number;
  importedCount: number;
  needsReviewCount: number;
  skippedCount: number; // items with status SKIPPED (rows the parser rejected)
  error: string | null;
  finishedAt: string | null;
  createdAt: string;
  shelves: Array<DetectedShelf & { target: ShelfTargetDto }>; // stored mapping, else the default
};
```

New `ErrorCode` values (HTTP status in brackets): `IMPORT_NOT_FOUND` (404), `IMPORT_FILE_INVALID` (400), `IMPORT_FILE_TOO_LARGE` (413), `IMPORT_TOO_MANY_ROWS` (400), `IMPORT_IN_PROGRESS` (409), `IMPORT_NOT_AWAITING_MAPPING` (409), `IMPORT_MAPPING_INVALID` (400).

Rules:

- `ShelfDetector.detect(rows)` returns one `DetectedShelf` per distinct `shelfKey` found in `exclusiveShelf` and `shelves`, in first-seen order. `count` is the number of rows that carry the key (once per row). The `target` of each shelf in the job DTO is the stored `shelfMapping` when set. Before that it is the default, recomputed from the detected shelf names with `ShelfMapper.defaultMapping`, so the rows are not read again.
- `validateMapping(detected, mapping)` passes only when the mapping has exactly the detected keys: no missing key and no unknown key. Each target must match `ShelfTargetDto`.
- A file that is not a Goodreads CSV (binary, wrong header) is rejected by the SPEC 53 required-column check: 400 `IMPORT_FILE_INVALID`. A UTF-8 BOM is handled by the parser (SPEC 53).
- Upload limits: file at most 5 MB, at most 5000 parsed rows, at least 1 parsed row.
- A parse error row (`MISSING_TITLE`, `INVALID_RATING`) becomes an item with `status SKIPPED`, `raw = { line, code }`, `message = code`. It is not counted in `totalRows`.

## Implementation plan

1. **Shared contract.** `packages/shared/src/imports.ts` (schemas, types, `IMPORT_*` codes), export from the index. Unit test of the schemas (valid and invalid mapping bodies).
2. **Prisma.** Models, enums, migration `*_import_tables`. Schema integration test (cascade from user and job, unique `importJobId + rowIndex`) next to `notifications` schema tests.
3. **Domain.** `shelf-detector.ts` and `import-mapping.ts` (`validateMapping`) with unit tests over the SPEC 53 `goodreads-export.csv` fixture.
4. **Repository and service.** `imports.repository.ts` (Prisma only: create job with items in one transaction, delete an `AWAITING_MAPPING` job, find by id and user, set mapping and `QUEUED` with a status guard, count items by status) and `imports.service.ts` (parse, limits, one-open-job rule, DTO mapping).
5. **Controller and module.** `imports.controller.ts` with `CsvUploadInterceptor` (multer directly, memory storage, field `file`, 5 MB limit; `LIMIT_FILE_SIZE` becomes 413 `IMPORT_FILE_TOO_LARGE`, any other upload error 400 `IMPORT_FILE_INVALID`, so both answer problem+json), `SessionGuard` and `UserThrottlerGuard`, `ZodValidationPipe` on the id param and the mapping body. `imports.module.ts` registered in the app module. Add `multer` and `@types/multer`. Integration tests (see criteria).
6. **Docs.** ARCHITECTURE, ROADMAP tick, spec status.
7. **e2e.** `apps/e2e/tests/imports-api.spec.ts`, helper `apps/e2e/support/imports-api.ts`, fixture `apps/e2e/fixtures/goodreads-export.csv` (copy of the SPEC 53 fixture). Run only the new files.

Each step leaves the system green and is committed on its own.

## Acceptance criteria

Upload (`POST /v1/imports/goodreads`):

- [x] 201 with an `ImportJobDto`: status `AWAITING_MAPPING`, `totalRows` 10 for `goodreads-export.csv`, counters 0, `skippedCount` 0.
- [x] The job has one `PENDING` item per parsed row, `rowIndex` 1 to 10, `raw` holding the typed row.
- [x] `shelves` lists every distinct shelf of the file with `name`, `count`, `exclusive`, and `target` equal to the SPEC 53 default (`read` is `STATUS READ`, `dnf` is `STATUS ABANDONED`, a custom shelf is `TAG`).
- [x] A file with a row that has no title and a row with rating `7` stores those rows as `SKIPPED` items with `message` `MISSING_TITLE` / `INVALID_RATING`, `skippedCount` 2, and `totalRows` counts only the good rows.
- [x] A CSV without `Exclusive Shelf` returns 400 `IMPORT_FILE_INVALID` naming the missing column, and stores nothing.
- [x] A file with no parsed rows, or a non-CSV binary file, returns 400 `IMPORT_FILE_INVALID`, and stores nothing.
- [x] A file over 5 MB returns 413 `IMPORT_FILE_TOO_LARGE`; a file with more than 5000 rows returns 400 `IMPORT_TOO_MANY_ROWS`. Nothing is stored.
- [x] A request with no `file` field returns 400 `IMPORT_FILE_INVALID`.
- [x] A second upload while the user's job is `AWAITING_MAPPING` replaces it: the old job and its items are gone, the new one exists.
- [x] A second upload while the user's job is `QUEUED` or `RUNNING` returns 409 `IMPORT_IN_PROGRESS` and changes nothing. A `COMPLETED` or `FAILED` job does not block.
- [x] Without a session: 401, and nothing stored.

Mapping (`PUT /v1/imports/{id}/mapping`):

- [x] A mapping with exactly the detected keys returns 200 with the job `QUEUED`, and `shelves[].target` shows the saved mapping (a changed shelf shows the new target).
- [x] A missing key, an unknown key, or an invalid target returns 400 `IMPORT_MAPPING_INVALID` (or the Zod validation error for a malformed body), and the job stays `AWAITING_MAPPING`.
- [x] A second PUT on a `QUEUED` job returns 409 `IMPORT_NOT_AWAITING_MAPPING` and keeps the first mapping.
- [x] Two parallel PUTs: exactly one gets 200, the other 409.
- [x] Another user's job returns 404 `IMPORT_NOT_FOUND`, and the job is unchanged. An id that does not exist returns the same 404. A non-UUID id returns 400.
- [x] Without a session: 401.

Status (`GET /v1/imports/{id}`):

- [x] The owner gets the same `ImportJobDto` as after upload or PUT.
- [x] Another user, or an unknown id: 404 `IMPORT_NOT_FOUND`. Without a session: 401.

General:

- [x] Deleting the user deletes their jobs and items.
- [x] `POST` and `PUT` count against the `writes` rate-limit bucket: the controller uses `UserThrottlerGuard` with no named bucket, like every other mutating controller; the 429 behavior is covered by `rate-limit.integration.test.ts`, not repeated here.
- [x] Two parallel uploads by one user leave exactly one job.
- [x] An unknown id is 404 `IMPORT_NOT_FOUND`; a non-UUID id is 400 `VALIDATION_ERROR`. `GET` has no rate-limit bucket.
- [x] No library, catalog, reading or notification row is created by any of these calls.
- [x] `pnpm lint && pnpm typecheck && pnpm test` pass.

### UI states

N/A: no screen or component changes. S15 is built in M11.4.

### Tests that must pass

- Unit: `shelf-detector.test.ts`, `import-mapping.test.ts`, `packages/shared` imports schema test.
- Integration: `apps/api/src/modules/imports/imports.integration.test.ts` and the Prisma schema integration test.
- e2e: `apps/e2e/tests/imports-api.spec.ts` through `page.request`: upload of the 10-row fixture, changed mapping, status read, anonymous 401, another user 404, bad file 400, one-open-job 409. No a11y, mobile or Spanish case: no UI and no new strings.

## Decisions

- **Yes:** items are stored at upload, one `PENDING` row each, and the CSV text is not kept. M11.3 resumes from `processedRows` and the items. **No:** a `rawCsv` column; it is not in ARCHITECTURE and doubles the stored data.
- **Yes:** `PUT mapping` only sets `QUEUED`. **No:** enqueueing now; there is no handler, and M11.3 owns the job.
- **Yes:** `GET /v1/imports/{id}` is in this spec, because the mapping step and the progress screen both need it. **No:** items list and resolve; they belong with the job and the review screen.
- **Yes:** one open job per user. A new upload replaces an `AWAITING_MAPPING` job, and a `QUEUED` or `RUNNING` job blocks with 409. **No:** unlimited jobs; they would multiply Open Library traffic against the 1 request per second budget.
- **Yes:** limits of 5 MB and 5000 rows. A 5000-row import is about 85 minutes at 1 request per second, which is the practical upper bound for a free-tier job. **No:** a higher cap.
- **Yes:** another user's job is 404, not 403, so job ids are not probed. **No:** 403.
- **Yes:** parse error rows are stored as `SKIPPED` items so the summary can show them. **No:** dropping them silently.
- **Yes:** `multer` with memory storage through Nest `FileInterceptor`. **No:** a raw `text/csv` body; it breaks the multipart contract in ARCHITECTURE §7.
- **Yes:** `userBookId` has no foreign key for now. **No:** a relation now; M11.3 chooses the delete behavior when it writes the column.
- **Yes:** no tag color in the mapping now. **No:** inventing a color field; M11.4 owns the picker and the schema change.
- **Yes:** `detectedShelves` stores only `DetectedShelf` data; the default target is recomputed with `ShelfMapper.defaultMapping`. **No:** storing the default twice.

## Risks

| Risk | Mitigation |
| --- | --- |
| Large upload held in memory | Hard 5 MB limit in `multer`, checked before parsing; 413 on overflow |
| Two requests race on `PUT mapping` | The update is guarded by `status = AWAITING_MAPPING`; the loser gets 409; tested |
| Upload and replace race | Delete of the old job and create of the new one run in one transaction taken under a per-user `pg_advisory_xact_lock`, so two parallel uploads leave one job; tested |
| A CSV with a formula-looking cell stored in `raw` | `raw` is JSON and never rendered or exported as a spreadsheet by this spec |

## What is **not** in this spec

- The import job, enqueueing, notifications, or any library write.
- Items list and resolve endpoints.
- Any web change, tag colors, export.

Each one, if it lands, goes in its own spec.
