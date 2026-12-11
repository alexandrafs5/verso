# SPEC 38 — Books behind a genre or an author in Stats

> **Status:** Implemented
> **Depends on:** SPEC 36, SPEC 37
> **Date:** 2026-12-10
> **Objective:** Show which finished books count for a genre or an author on the Stats screen.

## Scope

**In:**

- `GET /v1/me/stats/books` in `modules/stats`, with its Zod schemas in `packages/shared/src/stats.ts`.
- A dialog on `/stats`, opened from a genre or an author.
- English and Spanish strings, unit, integration and Playwright tests.
- Docs: `ARCHITECTURE.md` (§8), `docs/DESIGN.md` (S10).

**Out of scope (for future specs):**

- Lists for the headline numbers, the records or the pace chart.
- Filtering the Library screen by genre or author.
- Any new table or migration.

## Data model

No new tables.

```ts
statsBooksQuerySchema = { from?: date, to?: date, genre?: slug, author?: uuid }
// from and to go together; exactly one of genre and author

statsBooksResponseSchema = {
  items: [{
    userBookId: uuid | null,   // null for an archived book
    title: string,
    authors: string[],
    coverUrl: string | null,
    finishedOn: date | null,   // latest finish inside the period
    reads: int,                // finished readings inside the period
  }],
}
```

## Behavior

- The books are the ones the stats count: `FINISHED` readings in the period, with the same rules as `genres` and `authors` (SPEC 36). All time includes reads without a date.
- One row per book. The sum of `reads` equals the number shown for the genre or author.
- Order: latest finish first, undated last, then title.
- 401 without a session. 400 `VALIDATION_ERROR` for a bad query. Only the session user's books.
- No pagination and no cache.
- A genre is opened from its row, by mouse, touch or keyboard. The chart keeps its look.
- An author row opens the dialog. The dialog has an "Author page" link, which replaces the link on the name.
- The dialog title is the genre or author name. Each row: cover, title, authors, finish date, "×N" when read more than once, and a link to `/library/{userBookId}` when there is one.
- States: row skeletons while loading, error with Retry. The empty state cannot happen from the screen and shows "No reading in this period".
- Full screen below 768px.

## Implementation plan

1. Shared schemas with unit tests.
2. Repository query, service, controller. Integration tests, including 401 and isolation between users.
3. Dialog and the query hook.
4. Open it from the author rows and the genre rows.
5. Docs.
6. `e2e` cases in `stats.spec.ts` and an axe scan with the dialog open.

## Acceptance criteria

- [ ] A genre and an author each open the list of their books in the chosen period.
- [ ] The reads in the list add up to the number on the screen.
- [ ] A second user's books never appear.
- [ ] The dialog works with the keyboard and returns the focus to the row.
- [ ] `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` pass.

### UI states: book list dialog

- [ ] **Normal:** rows with data.
- [ ] **Loading:** row skeletons.
- [ ] **Empty:** the message above.
- [ ] **Error:** message and Retry.
- [ ] **Light theme:** tokens only.
- [ ] **Dark theme:** tokens only.
- [ ] **Mobile:** full screen, no horizontal scroll.
- [ ] **Desktop:** centered dialog.

## Decisions

- **Yes:** a dialog over Stats, so the period and scroll stay. (User approved the proposal.)
- **Yes:** the list follows the chosen period. (User approved the proposal.)
- **Yes:** one row per book with a read count, so the numbers add up.\n- **Yes:** the genre bars are now plain HTML instead of Recharts, so each row is a button. This replaces the SPEC 37 decision for genres only.

## What is **not** in this spec

- Lists for other panels.
- Library filters.
- New tables.
