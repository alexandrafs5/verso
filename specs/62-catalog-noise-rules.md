# SPEC 62 — Catalog noise rules

> **Status:** Approved
> **Depends on:** SPEC 17, SPEC 18
> **Date:** 2026-12-14
> **Objective:** Merge more duplicate works and keep non-books out of search and author pages, with rules only (ROADMAP M13.1).

## Why this spec exists

A live check on 2026-12-14: "gatsby" gives 11 works of F. Scott Fitzgerald in the first 20 results.
"Great Gatsby", "The Great Gatsby" and "Gran Gatsby" stay apart.
Author pages show colouring books and collections next to the novels.

## Scope

**In:**

- **Merge key.** The normalized title also drops a leading article (`the`, `a`, `an`, `el`, `la`, `los`, `las`, `un`, `una`) and a trailing edition word (`illustrated`, `annotated`, `ilustrado`, `ilustrada`, `anotado`, `anotada`). A title that would become empty keeps its words.
- **Author variants.** Two results with the same key title merge when the first authors have the same surname and the same first initial ("F. Fitzgerald" and "F. Scott Fitzgerald").
- **Hidden.** Colouring books, summaries, study guides, workbooks and analyses are removed from search, quick results, author pages and series pages. A query that itself contains one of those words hides nothing.
- **Folded.** Collections, box sets and omnibus volumes go behind "Show more matches" in search and behind a new "Show more" button on the author page. Today the author page drops them.
- **Library first.** A work in the reader's library is never hidden.

**Out of scope:**

- Merging translations with different titles (except those that differ only by an article).
- Books about a book by another author.
- Duplicate author records.
- Any new data source.

## Data model

No database change. `AuthorDetail` in `packages/shared/src/catalog.ts` gets `moreWorks: WorkSummary[]`.
A new pure class in `apps/api/src/modules/catalog/domain/noise.ts` answers `hidden`, `folded` or `keep` for a title and a query.

## Implementation plan

1. `normalizeTitle`: articles and edition words, with tests from real titles.
2. Author variant merge, with tests that two different authors stay apart.
3. `domain/noise.ts` with English and Spanish patterns and tests. Real titles that must stay: "The Great Gatsby", "A Summary of My Life".
4. Use it in search, author and series.
5. `moreWorks` in the schema, the API and the author page, in English and Spanish.
6. Documents: ARCHITECTURE §7, DESIGN S2 and S5.
7. `e2e`: noisy titles in `fake-open-library.mjs`; extend `search.spec.ts` and `work.spec.ts`.

## Acceptance criteria

- [ ] "Great Gatsby", "The Great Gatsby" and "Gran Gatsby" by Fitzgerald show as one row for the English pair and at most one for the Spanish one.
- [ ] A colouring book does not appear for "gatsby" and does appear for "gatsby coloring".
- [ ] A box set sits behind "Show more matches" in search and behind "Show more" on the author page.
- [ ] A hidden kind of book that is in the library still shows.
- [ ] Unit, integration (with the unauthorized case) and e2e tests pass.

### UI states: author page "Show more"

- [ ] **Normal:** the button shows the count; it opens the folded works.
- [ ] **Loading:** N/A, the works arrive with the page.
- [ ] **Empty:** no button without folded works.
- [ ] **Error:** N/A, no extra request.
- [ ] **Light theme:** tokens only.
- [ ] **Dark theme:** tokens only.
- [ ] **Mobile:** 44 px touch target, no sideways scroll.
- [ ] **Desktop:** aligned with the work list.

## Decisions

- **Yes:** hide non-books and fold collections (chosen by the owner).
- **No:** hide collections. Readers do add omnibus volumes.
- **No:** fuzzy title matching. It merges different books.
