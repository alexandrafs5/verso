# SPEC 57 — Library export as CSV or JSON (M11.5)

> **Status:** Implemented
> **Depends on:** SPEC 53 (Goodreads parser and mapper), SPEC 56 (Settings → Data block)
> **Date:** 2026-12-12
> **Objective:** A user can download their whole library as a CSV or a JSON file from Settings → Data.

## Scope

**In:**

- `GET /v1/me/export?format=csv|json`, in a new `exports` module.
- JSON: every book of the caller, archived and hidden included, with status, rating, tags, review, readings, sessions, highlights, bookmarks and notes, plus yearly goals, profile favorites and all tags.
- CSV: one row per book, with Goodreads column names plus a few Verso columns. Verso's own import reads it.
- An Export block in Settings → Data with the buttons "Download CSV" and "Download JSON".
- EN and ES strings, unit, integration and e2e tests, docs.

**Out of scope (for future specs):**

- Importing the JSON file.
- Highlights, bookmarks, notes and sessions in the CSV. They are only in the JSON.
- Profile data, settings, followers, notifications and avatar or cover image files.
- Background or emailed exports.
- Account deletion (M12.2).

## Data model

No Prisma change and no migration.

```ts
// packages/shared/src/exports.ts
type ExportFormat = 'csv' | 'json';
type ExportQuery = { format: ExportFormat };

type LibraryExport = {
  version: 1;
  exportedAt: string; // ISO timestamp
  books: ExportBook[]; // oldest addedAt first
  tags: { name: string; color: TagColor }[]; // unused tags included
  goals: { year: number; targetBooks: number }[];
  favorites: { position: number; title: string }[];
};

type ExportBook = {
  title: string;
  subtitle: string | null;
  authors: string[];
  firstPublishYear: number | null;
  edition: {
    isbn10: string | null;
    isbn13: string | null;
    publisher: string | null;
    publishYear: number | null;
    language: string | null;
    pageCount: number | null;
  };
  status: BookStatus;
  rating: number | null; // 0-100
  addedAt: string;
  archivedAt: string | null;
  hiddenFromProfile: boolean;
  annotationVisibility: 'INHERIT' | 'PUBLIC' | 'PRIVATE';
  tags: string[];
  review: { body; visibility; containsSpoilers; createdAt; updatedAt } | null;
  readings: {
    number; state; startedOn; finishedOn; currentPage; percentBp;
    sessions: { localDate; fromPage; toPage; fromPercentBp; toPercentBp; pagesRead }[];
  }[];
  annotations: {
    type; page; percentBp; text; visibility; createdAt;
    notes: { body; visibility; createdAt }[];
  }[];
};
```

The file holds no internal ids.

### CSV columns

In this order:

| Column | Value |
| --- | --- |
| `Title` | work title |
| `Author` | first author |
| `Additional Authors` | other authors, comma separated |
| `ISBN`, `ISBN13` | wrapped as Goodreads does: `="..."`, `=""` when unknown |
| `My Rating` | `0` without a rating, else `rating / 20` rounded, at least 1 |
| `Publisher`, `Number of Pages`, `Year Published` | from the edition |
| `Original Publication Year` | `firstPublishYear` |
| `Date Read` | latest `finishedOn` of a finished reading, `YYYY/MM/DD` |
| `Date Added` | `addedAt` as a date in the user's time zone, `YYYY/MM/DD` |
| `Bookshelves` | tag names, comma separated; a comma inside a name becomes a space |
| `Exclusive Shelf` | `read`, `currently-reading`, `to-read` or `dnf` |
| `My Review` | review body, public or private |
| `Read Count` | number of finished readings |
| `Verso Rating` | 0-100 or empty |
| `Spoiler` | `yes`, `no` or empty |
| `Review Visibility` | `PUBLIC`, `PRIVATE` or empty |
| `Archived`, `Hidden` | `yes` or empty |

The file is RFC 4180, CRLF, UTF-8 with a BOM.

A text cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading `'`, so a spreadsheet does not run it as a formula. The two ISBN cells are the exception: Verso builds that formula and puts only digits and `X` inside it.

### Response

- `200`, `Content-Type` `text/csv; charset=utf-8` or `application/json; charset=utf-8`.
- `Content-Disposition: attachment; filename="verso-library-YYYY-MM-DD.csv"` (or `.json`), with today's date in the user's time zone.
- `400 VALIDATION_ERROR` for a missing or unknown `format`, `401` without a session, `429 RATE_LIMITED`.
- New rate limit bucket `export`: 10 requests per minute per user.
- An empty library answers `200` with the CSV header only, or with empty arrays.

### UI

Settings → Data, order: Import, Export, Archived books.

- Heading "Export your library".
- One line: "Download a copy of your books. The CSV works with other apps; the JSON also has your highlights, notes and reading sessions."
- Two secondary buttons: "Download CSV" and "Download JSON".
- While a download runs, its button is `aria-disabled` (it keeps the focus), is announced and reads "Preparing…". The other button stays usable.
- A failure shows the toast "We could not export your library. Try again." (429 shows the usual rate limit toast).
- The browser saves the file under the name the API sends.

## Implementation plan

1. `packages/shared/src/exports.ts`: query and export schemas, with tests.
2. `modules/exports/domain/`: pure CSV writer and book-to-row mapping, with unit tests. One test parses the output with `GoodreadsCsvParser` and `ShelfMapper`.
3. Bulk read by user in the owning modules, each through its exported service: library (books with tag links, tags, goals, favorites), catalog (editions with work and authors, by id), reading (readings and sessions), annotations (with notes), reviews.
4. `modules/exports`: controller, service, rate limit bucket, integration tests (both formats, empty library, another user's data absent, 400, 401, 429).
5. Web: file download in `lib/api-client.ts`, the Export block, EN and ES strings, component tests.
6. Docs: ARCHITECTURE §7, §8 and §10, DESIGN S13, ROADMAP tick.
7. e2e: `apps/e2e/tests/export.spec.ts`, plus `/settings/data` in `tests/a11y.spec.ts` if it is not covered.

## Acceptance criteria

- [x] `?format=json` answers a file that matches the `LibraryExport` schema, with archived and hidden books.
- [x] `?format=csv` answers one row per book with the columns above.
- [x] `GoodreadsCsvParser` reads an exported CSV with no row errors, and `ShelfMapper` gives back each book's status (see Risks for shelf-like tag names).
- [x] A title that starts with `=` is written with a leading `'`.
- [x] No export holds another user's book, note or review.
- [x] Without a session the endpoint answers 401.
- [x] Both buttons in Settings → Data save a file named `verso-library-<date>`.
- [x] A failed request shows the error toast and enables the button again.
- [x] The new strings show in Spanish for a Spanish user.
- [x] `apps/e2e/tests/export.spec.ts` passes (403 does not apply: the route has no user id).

### UI states: Export block

- [x] **Normal:** heading, line and two buttons.
- [x] **Loading:** `N/A` for a skeleton, the block loads no data; the pressed button shows "Preparing…".
- [x] **Empty:** `N/A`, an empty library still downloads a valid file.
- [x] **Error:** toast, button enabled again.
- [x] **Light theme:** uses tokens.
- [x] **Dark theme:** uses tokens.
- [x] **Mobile:** buttons wrap, no horizontal scroll.
- [x] **Desktop:** buttons side by side.

## Decisions

- **Yes:** full library, archived and hidden included. It is the user's own data.
- **Yes:** Goodreads column names in the CSV, so other apps and Verso can read it.
- **No:** several CSVs in a zip. It needs a new dependency.
- **Yes:** two buttons. **No:** radio group plus one button.
- **Yes:** read through each owning module's service. ARCHITECTURE §7 already names them; no new read exception.
- **Yes:** build the file in memory. **No:** streaming, which ARCHITECTURE §7 mentions; step 6 corrects that line. A few users with small libraries do not need it.
- **Yes:** ABANDONED is written as the shelf `dnf`, which the import maps back to Abandoned.
- **Yes:** its own `export` bucket, because one request reads the whole library.

## Risks

| Risk | Mitigation |
| --- | --- |
| Importing the CSV again loses annotations, sessions, fine ratings and the archived and hidden flags | The screen line says what only the JSON has; the Verso columns keep the values for the reader |
| A tag named `dnf`, `abandoned` or `did-not-finish` on a book that is not abandoned makes the import suggest Abandoned; tags named `read`, `to-read` or `currently-reading` are not imported | The mapping step lets the user set the shelf to Tag; the JSON keeps every tag |
| On re-import, a formula-guarded `'` stays in the text, a finished book without a date takes `Date Added` as its finish date, and a huge file can pass the import limits (5 MB, 5,000 rows) | Accepted: rare at this scale, and the JSON keeps the exact values |
| A very large library makes a slow request on Render Free | Accepted at this scale; one query per table, no per-book queries |

## What is **not** in this spec

- JSON import.
- Annotations or sessions in the CSV.
- Profile, settings or social data.
- Images.
- Background or emailed exports.
- Account deletion.
