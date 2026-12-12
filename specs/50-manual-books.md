# SPEC 50 — Manual books: create endpoint and S14 form (M10.1)

> **Status:** Implemented
> **Depends on:** SPEC 14, SPEC 18, SPEC 20, SPEC 04 (generated cover), SPEC 11 (avatar upload pattern)
> **Date:** 2026-12-12
> **Objective:** Let a user create a private manual book (Work and Edition with review status PENDING) from the S14 form at `/books/new`, with an optional cover upload, and then add it to their library with the existing add flow.

## Why this spec exists

Open Library does not have every book. DESIGN S14 and the "Add it manually" link on search (already in `SearchResultsList.tsx`, pointing to `/books/new`) need a target. The `Work` and `Edition` tables already carry `source`, `catalogStatus`, `reviewStatus` and `createdById`, and `canView` in `CatalogService` already hides a PRIVATE work from everyone but its creator, so this spec adds the write path and the screen, not new tables. The admin queue (M10.2) and the approval notification (M10.3) come later and rely on `reviewStatus = PENDING`.

## Scope

**In:**

- `POST /v1/books/manual`: creates one `Work` (`source = MANUAL`, `catalogStatus = PRIVATE`, `reviewStatus = PENDING`, `createdById = caller`) and one `Edition` (`source = MANUAL`, `createdById = caller`) in one transaction, with authors, genres and an optional series. 201 `{ workRef, editionRef }`.
- `POST /v1/books/manual/cover-upload-url`: signed upload URL for a cover, same pattern as the avatar (SPEC 11), under `covers/{userId}/{uuid}.{ext}`.
- Cover on create: the body may carry `coverPath` (a path this API issued). The server checks the owner prefix and stores `FileStorage.publicUrl(path)` in `Edition.coverUrl`. No `coverPath` means `coverUrl = null` and the UI draws the generated cover (SPEC 04).
- Shared Zod schemas in `packages/shared/src/manual-book.ts`, exported from the index.
- Domain rules in `apps/api/src/modules/catalog/domain/manual-book.ts` (pure, no Nest or Prisma): input normalization (trim, collapse spaces, drop blank authors, dedupe authors case-insensitively inside one request), series position rule, cover path build and ownership check.
- Repository method `CatalogRepository.createManualBook` (Prisma only, one transaction) and service method `ManualBookService.createManualBook` (a new class in the `catalog` module, see Decisions).
- S14 screen `/books/new` (`apps/web/src/features/manual-book/`, route under `app/(app)/books/new`): the form, live generated-cover preview, cover upload, a success state with the status picker that calls the existing `POST /v1/library`, and the note "Only you can see this book".
- i18n strings in English and Spanish.
- Docs: ARCHITECTURE (§7 catalog row, §8 endpoint rows, "Not built yet" line), ROADMAP tick. `docs/DESIGN.md` gets the details S14 now has.
- Tests: unit, integration (real Postgres) and e2e (see Acceptance criteria).

**Out of scope (for future specs):**

- Admin queue, approve, reject, merge (M10.2). `reviewStatus` stays PENDING forever in this spec.
- `MANUAL_BOOK_APPROVED` notification (M10.3).
- Editing or deleting a manual book after creation.
- Matching an existing `Author` by name. Every author name creates a new `Author` row (`olAuthorKey = null`); duplicates are for the admin merge to clean.
- Reusing an existing `Series`. A series name always creates a new `Series` row (`olSeriesKey = null`).
- Goodreads "Keep as manual book" (M11) and any import use of this endpoint.
- Edition format choice (stored as `OTHER`), subtitle, several editions per manual work.
- Cover cropping, resizing or conversion in the browser beyond a type and size check.
- Showing private manual books in search results (search stays Open Library plus public local works).

## Data model

No Prisma model and no migration. Existing columns are used as follows:

| Table | Values written |
| --- | --- |
| `Work` | `id` (UUID v7), `title`, `description` (synopsis), `firstPublishYear` (= form year), `source = MANUAL`, `catalogStatus = PRIVATE`, `reviewStatus = PENDING`, `createdById`, `seriesId`, `seriesPosition` |
| `Edition` | `id`, `workId`, `title` (= work title), `isbn10`, `isbn13`, `publisher`, `publishYear`, `language`, `pageCount`, `format = OTHER`, `coverUrl`, `source = MANUAL`, `createdById` |
| `Author` | one new row per name, `olAuthorKey = null` |
| `WorkAuthor` | `position` = order in the form |
| `Genre`, `WorkGenre` | genres picked from the fixed `GENRES` list; `Genre` rows are upserted by `slug` the same way `saveForLibrary` does today |
| `Series` | one new row when a series name is given, `olSeriesKey = null` |

```ts
// packages/shared/src/manual-book.ts
export const MANUAL_COVER_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MANUAL_COVER_MAX_BYTES = 2 * 1024 * 1024;

export const manualCoverUploadRequestSchema = z.object({
  contentType: z.enum(MANUAL_COVER_TYPES),
  size: z.number().int().positive().max(MANUAL_COVER_MAX_BYTES),
});
// response: signedUploadSchema (already in me.ts)

export const createManualBookSchema = z.object({
  title: z.string().trim().min(1).max(300),
  authors: z.array(z.string().trim().min(1).max(200)).min(1).max(10),
  pageCount: z.number().int().min(1).max(99999).optional(),
  isbn: z.string().trim().max(20).optional(), // ISBN-10 or 13, hyphens allowed; checked by the API
  publisher: z.string().trim().max(200).optional(),
  year: z.number().int().min(1).max(9999).optional(), // not after next year, checked by the API
  language: z.string().regex(/^[a-z]{2}$/).optional(), // ISO 639-1
  description: z.string().trim().max(5000).optional(),
  genres: z.array(z.string()).max(5).optional(), // slugs of GENRES
  series: z.object({ name: z.string().trim().min(1).max(200), position: z.number().min(0).max(9999).optional() }).optional(),
  coverPath: z.string().max(300).optional(),
});

export const manualBookCreatedSchema = z.object({ workRef: z.string(), editionRef: z.string() });
```

Conventions:

- `workRef` and `editionRef` are the bare UUIDs (the `ol:` prefix is only for Open Library refs, SPEC 15).
- Empty strings from the form are sent as absent fields; the schema rejects empty strings it does not strip.
- `year` greater than the current year plus one is 400 `VALIDATION_ERROR` (the service passes the clock in as a `now` argument, so the domain stays pure and tests can fix the date).
- ISBN: `parseIsbn` (already in `catalog-ref.ts`) normalizes and checks the checksum. A valid ISBN-10 is also stored as `isbn13` when it converts, as the Open Library save path does; the converted `isbn13` is what the unique index guards.
- Cover path: `covers/{userId}/{uuid}.{jpg|png|webp}`. The client never chooses the path; the API builds it in `cover-upload-url` and checks `isCoverPathOwnedBy(userId, path)` on create (403 `FORBIDDEN` otherwise).
- Rate limit: both endpoints use the existing `writes` bucket (no new bucket).

## Implementation plan

1. **Shared schemas.** Add `manual-book.ts` with the schemas above, export from `index.ts`, add `MANUAL_ISBN_TAKEN` to `ErrorCode` in `problem.ts`. Unit tests for the schemas.
2. **Domain.** `domain/manual-book.ts`: `normalizeManualBook(input, now)`, `buildCoverPath(userId, contentType, id?)`, `isCoverPathOwnedBy(userId, path)`. Unit tests (blank and duplicate authors, spacing, year bounds, ISBN-10 to 13, path ownership including `..` and foreign users).
3. **Repository and service.** `CatalogRepository.createManualBook` in one `$transaction`; `ManualBookService.createManualBook(userId, input)` normalizes, validates the ISBN, checks the cover path, maps a unique violation on `isbn13` to 409 `MANUAL_ISBN_TAKEN`, and returns `{ workRef, editionRef }`. `ManualBookService.createCoverUpload(userId, input)` calls `FileStorage.createUploadUrl` and maps `StorageNotConfiguredError` to 503 `STORAGE_UNAVAILABLE` (same as the avatar endpoint). Integration tests in `catalog.manual.integration.test.ts`.
4. **Controller.** Two routes in `catalog.controller.ts`, Zod pipes, 401 without a session. Integration tests for the HTTP layer: happy path, 400, 401, 403 (foreign cover path), 409 (taken ISBN), 503 (storage off).
5. **Visibility.** Prove with integration tests that the new work is visible to its creator and 404 to any other user on `GET /v1/works/{id}`, not in search, not on the series page of another user, and that `POST /v1/library` works for the creator and 404 for another user. Fix any read that leaks (none was needed: `canView` already covers every read the tests hit).
6. **Web API client and hooks.** `features/manual-book/api.ts` (`createManualBook`, `requestCoverUpload`, `uploadCover` PUT to the signed URL), TanStack mutations, no component yet.
7. **Form screen.** `ManualBookForm` with react-hook-form and the shared schema; fields in S14 order; `AuthorsField` (add and remove rows, at least one); `GenresField` (chips from `GENRES`, max 5); `SeriesField`; `CoverField` (file input, live preview of the chosen image, or the generated cover from the title and first author, SPEC 04); helper text "Without a page count, progress for this book will be in percentage only." shown while page count is empty; route `/books/new`; back link to search.
8. **Success state.** After create, replace the form with a card: cover, title, authors, the note "Only you can see this book", and the existing Add-to-library control (status picker) pointing at the new `workRef`/`editionRef`; links "Go to book" (work page) and "Add another book". The create is not repeated on a second click.
9. **i18n and docs.** Strings in `packages/i18n` (en, es), ARCHITECTURE, DESIGN S14 details, ROADMAP tick, SPEC status.
10. **e2e.** `apps/e2e/tests/manual-book.spec.ts` and `manual-book.mobile.spec.ts`; add the page to `tests/a11y.spec.ts`; helpers in `support/library-api.ts` (create manual book through the API).

Each step leaves the system green and is committed on its own.

## Acceptance criteria

API:

- [x] `POST /v1/books/manual` with title and one author answers 201 `{ workRef, editionRef }`; the `Work` row has `source = MANUAL`, `catalogStatus = PRIVATE`, `reviewStatus = PENDING`, `createdById` = caller; the `Edition` row has `source = MANUAL`, `format = OTHER`.
- [x] Authors are stored in form order in `WorkAuthor.position`; blank names are dropped; case-insensitive duplicates in one request collapse to one.
- [x] A series name creates one `Series` row and sets `seriesId` and `seriesPosition`; no series name leaves both null.
- [x] Genres outside `GENRES` are 400 `VALIDATION_ERROR`; known genres create `WorkGenre` rows.
- [x] An invalid ISBN (bad checksum or length) is 400 `INVALID_ISBN`; an ISBN whose ISBN-13 form is already on any edition is 409 (the unique index guards `isbn13` only) `MANUAL_ISBN_TAKEN` and nothing is created (no orphan `Work`, `Author` or `Series`).
- [x] A year after next year, a page count of 0, or a missing title or author is 400 `VALIDATION_ERROR`.
- [x] `POST /v1/books/manual/cover-upload-url` answers 200 `{ path, uploadUrl, token }` with `path` under `covers/{userId}/`; an unsupported type or a size over 2 MiB is 400; storage not configured is 503; 401 without a session.
- [x] Creating with a `coverPath` of another user, with `..`, or not under `covers/` is 403; with the caller's path it stores `publicUrl(path)` in `Edition.coverUrl`.
- [x] Both endpoints are 401 without a session and count against the existing write rate-limit bucket.
- [x] The creator reads the work (`GET /v1/works/{workRef}`) and adds it with `POST /v1/library`; any other user gets 404 `CATALOG_NOT_FOUND` on both; it does not appear in `GET /v1/search/books` for anyone.
- [x] A user who has the manual book in their library sees it in `GET /v1/library`; the work does not appear in any other user's library, profile or public review list (access-control tests, SPEC 45 rule: private work never public).

Web:

- [x] The "Add it manually" link on search reaches `/books/new`.
- [x] Submitting a valid form creates the book, shows the success card with "Only you can see this book", and the status picker adds it to the library.
- [x] Without a cover file the preview and the saved book show the generated cover; with a cover file the preview shows the chosen image.
- [x] A file that is not JPEG, PNG or WebP, or is over 2 MiB, shows an inline error and is not uploaded.
- [x] An empty title or no author shows field errors and sends nothing; the page-count helper text shows only while page count is empty.
- [x] A taken ISBN shows an inline error on the ISBN field with a link to search for that ISBN.
- [x] A failed create keeps the form values and shows an error with a retry; a failed cover upload keeps the form and offers retry or "Continue without cover".
- [x] The submit button is disabled while the request runs, so a double click creates one book.
- [x] Spanish copy exists for every new string; no hardcoded user-facing text; no emojis; icons have text labels.
- [x] Keyboard: every control reachable, author rows addable and removable by keyboard, errors announced (`aria-live`), cover preview has alt text.
- [x] axe finds no violations on `/books/new` in light and dark.

### UI states: Manual book form (`/books/new`)

- [x] **Normal:** all S14 fields present, empty, submit enabled once title and one author exist.
- [x] **Loading:** N/A for the page (no data to load); submitting shows a pending button ("Saving"), also during the cover upload.
- [x] **Empty:** N/A (a form has no empty state); the cover area shows the generated cover until a file is chosen.
- [x] **Error:** field errors, taken-ISBN error, upload failure and create failure as described above.
- [x] **Light theme:** legible, theme tokens only.
- [x] **Dark theme:** legible, theme tokens only.
- [x] **Mobile:** single column, no horizontal scroll, success card fits.
- [x] **Desktop:** two columns allowed (cover left, fields right) per the design reference.

### UI states: Manual book success card

- [x] **Normal:** cover, title, authors, privacy note, status picker, links.
- [x] **Loading:** the status picker shows its own pending state (existing control).
- [x] **Empty:** N/A.
- [x] **Error:** a failed add shows the control's existing error and keeps the card.
- [x] **Light theme:** legible.
- [x] **Dark theme:** legible.
- [x] **Mobile:** fits the width.
- [x] **Desktop:** fits the width.

### Tests that must pass

- Unit: `packages/shared/src/manual-book.test.ts`, `apps/api/src/modules/catalog/domain/manual-book.test.ts`, web component tests for the form and success card.
- Integration: `apps/api/src/modules/catalog/catalog.manual.integration.test.ts`.
- e2e: `apps/e2e/tests/manual-book.spec.ts`, `apps/e2e/tests/manual-book.mobile.spec.ts`, and the new page in `apps/e2e/tests/a11y.spec.ts`. The e2e API runs with storage unconfigured, so the e2e cover cases are: no cover (generated), a cover file of a wrong type (inline error), and a right-type file whose upload URL request answers 503 (error with "Continue without cover"). Uploading to real Supabase is a hand test.

## Decisions

- **Yes:** create only, then add through the existing `POST /v1/library`. Keeps the library module out of `catalog` and reuses the add rules (SPEC 20). **No:** one call that also creates the `UserBook`; it would couple two modules for no gain.
- **Yes:** the signed-URL upload of SPEC 11, with a path the API builds. The client cannot write outside its own folder. **No:** a multipart upload through the API (Render Free memory and body limits).
- **Yes:** a new `Author` row per name and a new `Series` row per series. A private book then never attaches to a public author or series page. Duplicates are the admin merge's job (M10.2). **No:** match by name; a private title could appear on a public author page.
- **Yes:** `Edition.title` equals the work title; `Work.firstPublishYear` and `Edition.publishYear` both take the form year (S14 has one year field).
- **Yes:** ISBN optional; a taken ISBN is 409 with its own code because `isbn13` is unique and the user can act on it (search for the existing book). **No:** silently dropping the ISBN.
- **Yes:** `format = OTHER`. S14 does not ask for a format.
- **Yes:** the same genre list as search (`GENRES`), so a manual book that gets approved later filters like any other. **No:** free-text genres.
- **Yes:** private manual books stay out of search. The creator reaches them from their library and the success card. **No:** a "my manual books" search section (later, if wanted).
- **Yes:** e2e covers the cover flow only up to what the unconfigured storage allows; the real upload is a hand test. **No:** a fake Supabase server in e2e; too much machinery for one upload.

- **Yes:** a separate `ManualBookService` (same module, same repository). `CatalogService` is built by hand in several tests, and a new constructor argument for `FileStorage` would touch all of them. Reads stay in `CatalogService`.
- **Yes:** the form validates in the browser with the shared schema plus the year bound, and the API answers the same codes, so a bypass gets a clean 400.

## Risks

| Risk | Mitigation |
| --- | --- |
| A private work leaks through a read that forgot `catalogStatus` (series, author, reviews, profile, favorites) | Step 5 integration tests hit each read as a second user; `Work` reads outside `canView` are the cases of the "keeps the work private" integration test |
| Two users create the same ISBN at once | The unique index decides; the loser gets 409 `MANUAL_ISBN_TAKEN`, transaction rolls back |
| Orphan uploaded cover when the create fails or is abandoned | Accepted for F1 (free tier, tiny volume); the cleanup job does not touch covers (SPEC 49 out of scope) |
| A client sends a path for someone else's cover | `isCoverPathOwnedBy` check, 403, unit and integration tests |
| Spam of manual books by one user | Existing write rate-limit bucket; admin reviews the queue (M10.2) |

## What is **not** in this spec

- Admin queue, approve, reject, merge (M10.2) and the approval notification (M10.3).
- Editing or deleting a manual book.
- Author or series reuse, or any matching by name.
- Private books in search results.
- Goodreads import use of manual books (M11).
- Cover resize or crop.

Each one, if it lands, goes in its own spec.
