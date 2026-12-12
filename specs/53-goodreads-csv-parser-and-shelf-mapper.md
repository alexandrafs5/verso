# SPEC 53 — Goodreads CSV parser and shelf mapper (M11.1)

> **Status:** Implemented
> **Depends on:** SPEC 19 (library tables and reading lifecycle), SPEC 23 (tags)
> **Date:** 2026-12-12
> **Objective:** Add two pure domain classes in a new `imports` module, `GoodreadsCsvParser` (CSV text to typed rows) and `ShelfMapper` (shelves to a status and tags), with unit tests on real-format fixture CSVs.

## Why this spec exists

M11 imports a Goodreads library in four later steps: tables and endpoints (M11.2), the background job (M11.3), the screens (M11.4) and export (M11.5). All of them need one agreed reading of the Goodreads export. This spec builds only that reading, with no Nest, Prisma or HTTP, so the rules can be tested alone and the later tasks only wire them.

## Scope

**In:**

- `apps/api/src/modules/imports/domain/goodreads-csv-parser.ts`: class `GoodreadsCsvParser` with `parse(text)`. Hand-written RFC 4180 reader, no new dependency.
- `apps/api/src/modules/imports/domain/shelf-mapper.ts`: class `ShelfMapper` with `defaultMapping`, `resolve` and `ratingToScore`.
- Fixture CSVs in the real Goodreads export format, built by hand with invented titles and authors.
- Unit tests (Vitest) for both classes.
- Docs: ARCHITECTURE §6 table rows for both classes (exact signatures), ROADMAP tick, spec status.

**Out of scope (for future specs):**

- The `imports` Nest module, controller, service, repository, Prisma tables and endpoints (M11.2).
- Upload handling, file size limits, shelf detection from a stored file (M11.2).
- Matching rows to catalog works, ISBN lookup, the `import.goodreads` job, `NEEDS_REVIEW` (M11.3).
- Mapping Goodreads review text to a Verso review, dates to readings and `readCount` to several readings. The parser only carries the values. Applying them is M11.3.
- The `IMPORT_FINISHED` notification (M11.3).
- Screens and the e2e import journey (M11.4).
- Export (M11.5).
- Goodreads columns not listed below (Book Id, Publisher, Binding, Year Published, and the others).

## Data model

No Prisma model, no migration, no shared schema change. Types live next to the classes in `apps/api/src/modules/imports/domain/`.

```ts
// goodreads-csv-parser.ts
export type GoodreadsRow = {
  line: number; // 1-based position among non-blank data rows (blank lines are not counted, it is not the file line number)
  title: string;
  author: string;
  isbn10: string | null; // ="0316769487" unwrapped; null when empty
  isbn13: string | null;
  rating: number; // 0-5 as in the file; 0 means unrated
  exclusiveShelf: string; // as in the file, e.g. "read"
  shelves: string[]; // "Bookshelves" split on comma, trimmed, no empties, no duplicates (case-insensitive)
  dateRead: string | null; // YYYY-MM-DD; null when empty or not a valid date
  dateAdded: string | null;
  readCount: number; // 0 when empty or not a number
  review: string | null; // null when empty
  pageCount: number | null; // null when empty, not a number or < 1
};

export type GoodreadsRowError = { line: number; code: 'MISSING_TITLE' | 'INVALID_RATING' };

export type GoodreadsParseResult = { rows: GoodreadsRow[]; errors: GoodreadsRowError[] };
```

```ts
// shelf-mapper.ts
export type ShelfTarget = { kind: 'STATUS'; status: BookStatus } | { kind: 'TAG' };
export type ShelfMapping = Record<string, ShelfTarget>; // key = shelfKey(name)
export type ResolvedRow = { status: BookStatus; tags: string[] };
```

`BookStatus` is `BookStatus` from `packages/shared` (`READING`, `READ`, `WANT_TO_READ`, `ABANDONED`).

Rules for `GoodreadsCsvParser.parse(text)`:

- Reads RFC 4180: quoted fields, `""` as a quote, commas and line breaks inside quotes, CRLF or LF. A leading BOM is removed.
- The header row must contain `Title`, `Author` and `Exclusive Shelf`. If one is missing, `parse` throws `GoodreadsFormatError` with the missing column names. All other columns are optional: a missing optional column gives `null`, `0` or an empty list.
- Columns are found by header name, never by position. Column order and extra columns do not matter.
- ISBN wrapping `="..."` is stripped. `=""` and an empty cell give `null`.
- `Date Read` and `Date Added` come as `YYYY/MM/DD`. The parser outputs `YYYY-MM-DD`. A value that is not a real calendar date gives `null`, with no error.
- A row with an empty `Title` goes to `errors` as `MISSING_TITLE`. A `My Rating` that is not an integer 0 to 5 goes to `errors` as `INVALID_RATING`. Neither stops the parse. A bad row is not in `rows`.
- A fully empty line (including a trailing one) is skipped and does not count as a data row.
- An empty `My Rating` cell, or a missing column, gives rating `0`. `GoodreadsFormatError` is exported from `goodreads-csv-parser.ts` and carries `missingColumns: string[]`.
- `ShelfMapper` methods are instance methods. `shelfKey` is an exported function of `shelf-mapper.ts`.

Rules for `ShelfMapper`:

- `shelfKey(name)`: lowercase, trimmed, runs of spaces, underscores or hyphens become one `-`. So `To Read`, `to_read` and `to-read` share a key.
- `defaultMapping(rows)` returns one entry for every distinct key found in `exclusiveShelf` and `shelves` of the given rows:
  - `read` → `STATUS READ`; `currently-reading` → `STATUS READING`; `to-read` → `STATUS WANT_TO_READ`.
  - `dnf`, `abandoned`, `did-not-finish` → `STATUS ABANDONED`.
  - every other key → `TAG`.
- `resolve(row, mapping)` returns `{ status, tags }`:
  - Base status comes from the mapping of `exclusiveShelf`. If that entry is a `TAG` (a custom exclusive shelf) the row has no base status yet.
  - A custom shelf mapped to `STATUS` overrides the base. When several do, the first in this order wins: `ABANDONED`, `READING`, `READ`, `WANT_TO_READ`.
  - A row with no status after that gets `READ` when `dateRead` is set, else `WANT_TO_READ`.
  - `tags` are the shelves mapped to `TAG`, plus the exclusive shelf when it is a `TAG`, with the original spelling of the first occurrence, no duplicates, in file order. A shelf missing from `mapping` is treated as `TAG`.
  - The three Goodreads exclusive names, and any shelf mapped to `STATUS`, never become tags.
- `ratingToScore(rating)`: `0` gives `null`, 1 to 5 give `rating * 20`. Any other input throws `RangeError`.
- The user can override any entry (change a `TAG` to a `STATUS`, a `STATUS` to a `TAG`, or one status to another) by editing the `ShelfMapping` before calling `resolve`. The mapper has no other state.

## Implementation plan

1. **Fixtures.** Create `apps/api/src/modules/imports/domain/fixtures/` with `goodreads-export.csv` (10 data rows: BOM, CRLF, `="…"` ISBNs, a review with a quoted comma and line break, a `""` quote, shelves `read`, `currently-reading`, `to-read`, `dnf`, custom tags, one custom exclusive shelf, one unrated, one bad date), `goodreads-minimal.csv` (only the three required columns), `goodreads-missing-columns.csv` (no `Exclusive Shelf`) and `goodreads-bad-rows.csv` (empty title, rating `7`). Commit with the spec. No test yet.
2. **Parser.** `goodreads-csv-parser.ts` and `goodreads-csv-parser.test.ts`: reader (BOM, CRLF, quotes, line breaks in cells, blank lines), required columns, ISBN unwrapping, dates, numbers, shelves split, row errors, the four fixtures.
3. **Mapper.** `shelf-mapper.ts` and `shelf-mapper.test.ts`: `shelfKey`, `defaultMapping` over the 10-row fixture, `resolve` rules (exclusive base, DNF override, priority between overrides, custom exclusive shelf, fallback by `dateRead`, tag order and duplicates), user override, `ratingToScore`.
4. **Docs.** ARCHITECTURE §6 rows for the two classes (signatures, rule summary), ROADMAP tick, spec status `Implemented`.
5. **e2e.** N/A: no UI. No e2e run for this task.

Each step leaves the system green and is committed on its own.

## Acceptance criteria

- [x] `parse` of `goodreads-export.csv` returns 10 rows and 0 errors, in file order, with `line` 1 to 10.
- [x] A review cell with a quoted comma, a line break and `""` is returned exactly, with the line break kept.
- [x] `="0316769487"` gives `0316769487`; `=""` gives `null`; the same for `ISBN13`.
- [x] `2023/05/09` gives `2023-05-09`; `2023/02/30` and an empty cell give `null`.
- [x] A file with a BOM and CRLF parses the same as one with LF and no BOM.
- [x] A file with columns in another order, or with extra columns, parses the same.
- [x] A header without `Exclusive Shelf` throws `GoodreadsFormatError` naming that column.
- [x] `goodreads-minimal.csv` parses; optional values are `null`, `0` or `[]`.
- [x] A row with an empty `Title` is in `errors` as `MISSING_TITLE`; a rating of `7` as `INVALID_RATING`; the other rows still parse.
- [x] `Bookshelves` `"fantasy, favorites,Fantasy"` gives `['fantasy', 'favorites']`.
- [x] `defaultMapping` maps `read`, `currently-reading`, `to-read` to their statuses and `dnf`, `Abandoned`, `Did Not Finish` to `ABANDONED`. Every other shelf is `TAG`.
- [x] `resolve` of a row with exclusive shelf `read` and custom shelf `dnf` gives `ABANDONED` and no `dnf` tag.
- [x] `resolve` of a row with custom shelves mapped to `READING` and `ABANDONED` gives `ABANDONED`.
- [x] `resolve` of a row with custom exclusive shelf `owned` and a `dateRead` gives `READ` and tag `owned`; without `dateRead` it gives `WANT_TO_READ`.
- [x] After the user changes a `TAG` shelf to `STATUS ABANDONED`, `resolve` uses it. After a `STATUS` shelf is changed to `TAG`, it becomes a tag.
- [x] `ratingToScore(0)` is `null`, `ratingToScore(4)` is `80`, `ratingToScore(6)` and `ratingToScore(2.5)` throw `RangeError`.
- [x] The two classes import nothing from `@nestjs/*` or `@prisma/*`.
- [x] No new dependency is added to any `package.json`.
- [x] `pnpm lint && pnpm typecheck && pnpm test` pass.

### UI states

N/A: no screen or component changes.

### Tests that must pass

- Unit: `apps/api/src/modules/imports/domain/goodreads-csv-parser.test.ts` and `shelf-mapper.test.ts`.
- Integration: none. No endpoint, no Prisma.
- e2e: none, not even the existing suite (no UI change, see decisions).

## Decisions

- **Yes:** a hand-written RFC 4180 reader. The format is small, a dependency needs a PR reason, and the unit tests pin the edge cases. **No:** `csv-parse`; it adds a dependency for about 60 lines.
- **Yes:** fixtures built by hand in the documented format, with invented data. The repo is public. **No:** a real personal export; it carries personal data. **Risk accepted:** a hand-built file may miss a quirk of the live export. M11.4 testing with a real export will show it.
- **Yes:** the parser returns plain typed values and never throws for one bad row. It throws only when the file is not a Goodreads export (missing required column). **No:** raw strings; every later task would repeat the conversion.
- **Yes:** columns by header name. Goodreads has changed column order before. **No:** by position.
- **Yes:** an invalid date becomes `null` with no error. The book is still importable and the date is a minor detail. **No:** failing the row.
- **Yes:** rating stays 0 to 5 in the parser and `ratingToScore` converts. This keeps the file's meaning in the parser and the Verso scale in the mapper, as ARCHITECTURE §6 describes. **No:** converting in the parser.
- **Yes:** mapping keyed by `shelfKey`, so spelling variants of one shelf share one choice in the M11.4 mapping screen. **No:** keying by raw name.
- **Yes:** a custom shelf mapped to a status overrides the exclusive shelf, with a fixed priority. Real exports often have a book on `read` with a `dnf` shelf. **No:** only `ABANDONED` may override; the user can map any shelf to any status in S15, so one rule covers all.
- **Yes:** the fallback for an unknown exclusive shelf is `READ` if `dateRead` else `WANT_TO_READ`. **No:** `NEEDS_REVIEW` at this layer; the mapper always returns a status, M11.3 decides review cases by match quality.
- **Yes:** no e2e file in this task. The task adds no endpoint, screen or side effect that a browser or `page.request` can reach, so a test would only re-run the unit tests. The 10-row fixture is shaped for the M11.4 e2e journey (ARCHITECTURE §10) that will upload it. Rule: tasks with no UI run no e2e (task-run skill). Reported in the final report. **No:** a placeholder e2e spec.

## Hand test

One manual check no automation covers: parse your own real Goodreads export (never commit it) and confirm the row count matches Goodreads. Done by the human in M11.4, when the upload screen exists.

## Risks

| Risk | Mitigation |
| --- | --- |
| The live Goodreads export differs from the hand-built fixture | Columns by name, optional columns tolerated, unknown columns ignored. Real-export check listed as a hand test. |
| Very large files use too much memory | Out of scope here. M11.2 sets the upload limit; the parser works on one string. |
| Shelf names with unusual characters collide under `shelfKey` | Collision means one shared mapping entry; acceptable and tested for the common variants. |

## What is **not** in this spec

- Any Nest module, endpoint, Prisma table or migration.
- Catalog matching, the import job, `NEEDS_REVIEW`.
- Import screens and notification.
- Export.

Each one, if it lands, goes in its own spec.
