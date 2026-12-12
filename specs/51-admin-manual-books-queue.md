# SPEC 51 — Admin queue for manual books: approve, reject, merge (M10.2)

> **Status:** Implemented
> **Depends on:** SPEC 06 (guards), SPEC 14, SPEC 20, SPEC 50
> **Date:** 2026-12-12
> **Objective:** Let the admin list pending manual books, then approve (make public), reject (stay private) or merge one into an existing work, with merge moving every user's library data to the target in one transaction.

## Why this spec exists

SPEC 50 leaves every manual book at `reviewStatus = PENDING` and `catalogStatus = PRIVATE`. Merge is the risky part: it rewrites rows owned by other users across five tables. CLAUDE.md allows cross-module access only through exported services and records five exceptions, all read only. One transaction over several modules cannot be built from services, so this spec records a sixth exception, the first one that writes (see Decisions).

## Scope

**In:**

- API (all behind `SessionGuard` + `AdminGuard`, module `apps/api/src/modules/admin/`):
  - `GET /v1/admin/manual-books?status=PENDING|REJECTED` (default `PENDING`): oldest first, max 100 items, no cursor.
  - `GET /v1/admin/manual-books/{workId}`: detail of one manual book.
  - `POST /v1/admin/manual-books/{workId}/approve`
  - `POST /v1/admin/manual-books/{workId}/reject`
  - `POST /v1/admin/manual-books/{workId}/merge` with `{ targetWorkRef, targetEditionRef? }`.
- Domain rules in `apps/api/src/modules/admin/domain/` (pure): status transitions, merge plan (which source `UserBook` moves and which merges into an existing one, reading renumbering, one open reading).
- `AdminManualBooksRepository` (Prisma only): list, detail, and the merge transaction. This is the sixth recorded exception in CLAUDE.md and ARCHITECTURE §7.
- Merge target resolution through the exported `CatalogService` (`findWorkForLibrary` and `saveForLibrary`), so an Open Library target is saved when the admin merges into it.
- Shared Zod schemas in `packages/shared/src/admin.ts`, exported from the index. New `ErrorCode`s: `REVIEW_NOT_PENDING`, `MERGE_TARGET_INVALID`.
- Web (`apps/web/src/features/admin/`, routes `app/(app)/admin/page.tsx` and `app/(app)/admin/manual-books/[workId]/page.tsx`): S16 list, S16 detail with work search for the merge target, Approve, Reject and Merge with confirm dialogs. The existing avatar menu link to `/admin` stays. A non-admin who opens either route sees the not-found page.
- i18n strings, English and Spanish.
- Docs: ARCHITECTURE (§7 exception and admin row, §8 endpoint rows, "Not built yet" line), CLAUDE.md exception list, DESIGN S16 details, ROADMAP tick, SPEC status.
- Tests: unit, integration (real Postgres), e2e.

**Out of scope (for future specs):**

- `MANUAL_BOOK_APPROVED` notification (M10.3). Approve in this spec emits no event and no notification.
- Reject reason text, reject notification, undo of approve, reject, or merge.
- Editing a manual book's data before approving.
- Listing APPROVED or MERGED books in the admin UI. The API accepts only `PENDING` and `REJECTED`; the UI shows `PENDING` only.
- Merging authors or series (the new `Author` and `Series` rows from SPEC 50 stay where they are).
- Redirecting the old work id after a merge (`GET /v1/works/{mergedId}` keeps the SPEC 50 behavior).
- Admin role management (the role is set in the database).
- Pagination of the queue.

## Data model

No Prisma model and no migration. Existing columns are used as follows.

| Action | Rows written |
| --- | --- |
| Approve | `Work.catalogStatus = PUBLIC`, `Work.reviewStatus = APPROVED` |
| Reject | `Work.reviewStatus = REJECTED` (`catalogStatus` stays `PRIVATE`) |
| Merge | `Work.reviewStatus = MERGED`, `Work.mergedIntoId = target`, `catalogStatus` stays `PRIVATE`; `UserBook`, `Reading`, `Annotation` (through the `UserBook`), `Review`, `UserBookTag` and `ProfileFavorite` rows move to the target (rules below) |

```ts
// packages/shared/src/admin.ts
export const adminManualBookStatusSchema = z.enum(['PENDING', 'REJECTED']);

export const adminManualBookListQuerySchema = z.object({
  status: adminManualBookStatusSchema.default('PENDING'),
});

export const adminManualBookItemSchema = z.object({
  workRef: z.string(),
  title: z.string(),
  authors: z.array(z.string()),
  coverUrl: z.string().nullable(),
  creator: z.object({ id: z.string(), username: z.string().nullable(), name: z.string() }).nullable(),
  createdAt: z.string(), // ISO
  userCount: z.number().int(), // UserBook rows on the work, archived included
});

export const adminManualBookDetailSchema = adminManualBookItemSchema.extend({
  reviewStatus: z.enum(['PENDING', 'REJECTED']),
  description: z.string().nullable(),
  firstPublishYear: z.number().int().nullable(),
  editionRef: z.string(),
  isbn13: z.string().nullable(),
  publisher: z.string().nullable(),
  pageCount: z.number().int().nullable(),
  language: z.string().nullable(),
  genres: z.array(z.string()), // slugs
  series: z.object({ name: z.string(), position: z.number().nullable() }).nullable(),
});

export const adminMergeBodySchema = z.object({
  targetWorkRef: z.string(),
  targetEditionRef: z.string().optional(),
});
// approve and reject answer 204; merge answers 200 { targetWorkRef: string, movedUsers: number }
```

Merge rules (domain, pure, tested one by one):

- **Source** must be a `MANUAL` work with `reviewStatus = PENDING`. Any other state, `REJECTED` included, is 409 `REVIEW_NOT_PENDING` (see Decisions).
- **Target** must resolve through `CatalogService.findWorkForLibrary` as a work with `catalogStatus = PUBLIC` that is not the source. A private, manual-pending, merged or equal-to-source target is 409 `MERGE_TARGET_INVALID`. An `ol:` ref that is not saved yet is saved with `saveForLibrary(target, { editionRef, locale })`, using the admin's locale; the edition comes from `targetEditionRef` or the default edition (SPEC 20). A `targetEditionRef` that is not an edition of the target is the existing `EDITION_NOT_IN_WORK` error.
- **A user who does not hold the target:** their `UserBook` keeps its id and gets `workId = target` and `editionId = target edition`. Readings, annotations, review, tags and sessions follow it untouched.
- **A user who already holds the target (unique `userId + workId`):** keep the target `UserBook`; its status, rating, edition and visibility do not change. Then:
  - Source readings move to the target `UserBook`, renumbered after the target's highest `number`, in their old order.
  - If both sides have an `IN_PROGRESS` reading, the source one becomes `ABANDONED` (the partial unique index allows only one open reading). If only the source has one, it stays `IN_PROGRESS`.
  - Source annotations (with their notes) move to the target `UserBook`.
  - The source review moves only if the target `UserBook` has none; otherwise it is deleted.
  - Source `UserBookTag` rows move, skipping a tag the target already has.
  - The empty source `UserBook` is deleted.
- **`ProfileFavorite`:** `workId` becomes the target, except when that user already favorites the target; then the source favorite is deleted.
- **`Review.workId`** is set to the target for every moved or kept review.
- The user data moves in one `$transaction`; any failure rolls back all of it. An Open Library target is saved before that transaction starts, because `saveForLibrary` has its own writes. If the merge then fails, the saved target stays: it is a normal public work.

Conventions:

- `workRef` in the admin API is the bare UUID, like SPEC 50.
- `GET` of a work that is not a `MANUAL` work in `PENDING` or `REJECTED` is 404 `CATALOG_NOT_FOUND`.
- A non-admin is 403 `FORBIDDEN`, no session is 401. Admin routes use the existing `writes` rate-limit bucket for the three POSTs; the GETs are not limited.

## Implementation plan

1. **Shared schemas.** `admin.ts` with the schemas above, export from `index.ts`, add the two `ErrorCode` values. Unit tests.
2. **Domain.** `domain/review-transition.ts` (`PENDING` to `APPROVED`, `REJECTED`, `MERGED`; everything else rejected) and `domain/merge-plan.ts` (input: source and target user books per user; output: per-user action, reading renumbering, abandoned reading, review keep or drop, tag and favorite handling). Unit tests for every rule above, including both-open readings, review clash, tag overlap and favorite overlap.
3. **Repository and list/detail.** `AdminManualBooksRepository` with `list` and `detail`. `AdminModule`, `AdminManualBooksService`, controller with the two GET routes. Integration tests: 401, 403 for a normal user, admin happy path, the `REJECTED` filter, 404 for an Open Library or public work, creator and `userCount`.
4. **Approve and reject.** Service and routes. Integration tests: approve makes the work readable by another user and searchable as a public local work; reject keeps it private and removes it from the `PENDING` list; second action is 409; 401 and 403.
5. **Merge.** Repository transaction, service resolving the target through `CatalogService`, route. Integration tests (real Postgres): a user without the target, a user with the target (children moved, readings renumbered, both-open case, review clash, tag overlap, favorite overlap), an `ol:` target saved in the call, rollback of user data when a step fails, invalid targets (self, private, pending, merged), already-merged source 409, 401 and 403, access control (the creator and other holders read the target and no longer the source).
6. **Web API client and hooks.** `features/admin/admin-api.ts` and TanStack hooks (list, detail, three mutations that invalidate the list and detail). Reuse the existing search hook for the merge target.
7. **List screen.** `/admin`: rows with cover, title, authors, creator, date, user count; each row links to the detail. Empty state "No books pending review". Admin guard in the route (non-admin gets `notFound()`).
8. **Detail screen.** `/admin/manual-books/[workId]`: book data on the left, merge panel on the right (search field using the existing search endpoint, result list with a radio choice, edition picker only when the chosen work has editions the search result exposes; otherwise the default edition). Buttons Approve, Reject and Merge (disabled until a target is chosen), each with a confirm dialog that names the book and, for merge, the target and the user count. After an action, go back to the list with a toast.
9. **i18n and docs.** Strings (en, es), ARCHITECTURE, CLAUDE.md, DESIGN S16, ROADMAP, spec status.
10. **e2e.** `apps/e2e/tests/admin-manual-books.spec.ts` and `admin-manual-books.mobile.spec.ts`; admin and `/admin` pages in `tests/a11y.spec.ts`; helper `support/admin.ts` that promotes a registered user with `UPDATE "User" SET role = 'ADMIN'` through `pg` on `E2E_DATABASE_URL` (same pattern as `support/follows.ts`); fake Open Library data for one merge target in `support/fake-open-library.mjs`.

Each step leaves the system green and is committed on its own.

## Acceptance criteria

API:

- [x] Every admin endpoint is 401 without a session and 403 for a `USER`.
- [x] `GET /v1/admin/manual-books` lists `PENDING` manual works oldest first with cover, title, authors, creator, date and `userCount`; `?status=REJECTED` lists rejected ones; any other status is 400.
- [x] `GET /v1/admin/manual-books/{id}` returns the detail; a public, Open Library or merged work is 404 `CATALOG_NOT_FOUND`.
- [x] Approve sets `catalogStatus = PUBLIC` and `reviewStatus = APPROVED`; any user can then read `GET /v1/works/{id}`; the work leaves the `PENDING` list.
- [x] Reject sets `reviewStatus = REJECTED`; the work stays 404 for every user except its creator and holders; the creator keeps it in their library.
- [x] Approve, reject or merge on a work that is not `PENDING` is 409 `REVIEW_NOT_PENDING`.
- [x] Merge sets `reviewStatus = MERGED` and `mergedIntoId` and answers `{ targetWorkRef, movedUsers }`.
- [x] After merge, no `UserBook`, `Review` or `ProfileFavorite` row points at the source work.
- [x] A user who did not hold the target now holds it, with the same status, rating, readings, annotations, review and tags, on the target edition.
- [x] A user who held both keeps the target `UserBook` unchanged and gains the source readings renumbered after the target's, the source annotations and notes, and the source tags they lacked; the source review is kept only when the target has none.
- [x] If both `UserBook`s had an `IN_PROGRESS` reading, exactly one stays `IN_PROGRESS` (the target's) and the source one is `ABANDONED`.
- [x] A favorite on both works leaves one favorite (the target).
- [x] An Open Library `ol:` target is saved by the merge; if the transaction fails afterwards, no user data has moved and the source stays `PENDING`.
- [x] Target equal to the source, private, pending or merged is 409 `MERGE_TARGET_INVALID`; a `targetEditionRef` of another work is 409 `EDITION_NOT_IN_WORK`; nothing changes in any failure.
- [x] Merge, approve and reject sit behind `UserThrottlerGuard`, so the generic `writes` bucket applies to them (no dedicated 429 test; the guard is covered by SPEC 12).

Web:

- [x] The avatar menu Admin link reaches the list for an admin; a normal user opening `/admin` or a detail route sees the not-found page.
- [x] The list shows one row per pending book with the five data points and links to the detail.
- [x] Approve asks for confirmation, then the book leaves the list and a toast confirms.
- [x] Reject asks for confirmation, then the book leaves the list and a toast confirms.
- [x] Merge stays disabled until a target is chosen; the dialog names the book, the target and the user count; after it the book leaves the list.
- [x] A failed action keeps the page and shows an error with a retry; a 409 shows that the book was already reviewed and offers the list.
- [x] The buttons are disabled while a request runs, so a double click sends one request.
- [x] Spanish copy for every new string; no hardcoded user-facing text; no emojis; icons have text labels.
- [x] Keyboard: list rows, search, results, buttons and dialogs reachable; dialogs trap focus and close with Escape; results are announced (`aria-live`); covers have alt text.
- [x] axe finds no violations on the list and the detail in light and dark.

### UI states: Admin list (`/admin`)

- [x] **Normal:** rows with cover, title, authors, creator, date and user count.
- [x] **Loading:** skeleton rows, no layout jump.
- [x] **Empty:** "No books pending review".
- [x] **Error:** message with a retry.
- [x] **Light theme:** legible, tokens only.
- [x] **Dark theme:** legible, tokens only.
- [x] **Mobile:** rows stack, no horizontal scroll.
- [x] **Desktop:** table-like rows.

### UI states: Admin detail (`/admin/manual-books/[workId]`)

- [x] **Normal:** book data, merge search, three actions.
- [x] **Loading:** skeleton for the data; the search shows its own pending state.
- [x] **Empty:** merge search with no results shows the existing "no results" copy and keeps Merge disabled.
- [x] **Error:** load failure with a retry; 404 shows not found with a link to the list.
- [x] **Light theme:** legible, tokens only.
- [x] **Dark theme:** legible, tokens only.
- [x] **Mobile:** data above, merge panel below, dialogs fit.
- [x] **Desktop:** two columns.

### Tests that must pass

- Unit: `packages/shared/src/admin.test.ts`, `apps/api/src/modules/admin/domain/*.test.ts`, web component tests for list and detail.
- Integration: `apps/api/src/modules/admin/admin.integration.test.ts` (list, detail, approve, reject, guards) and `admin.merge.integration.test.ts` (merge).
- e2e: `apps/e2e/tests/admin-manual-books.spec.ts`, `admin-manual-books.mobile.spec.ts`, and the pages in `apps/e2e/tests/a11y.spec.ts`. Cases: a normal user and an anonymous visitor cannot open `/admin`; empty queue; approve then another user opens the book; reject then the creator still has it; merge into a fake Open Library work then a second holder sees the target in their library; Spanish list heading.

## Decisions

- **Yes:** a `AdminManualBooksRepository` that writes across catalog, library, reading, annotation and review tables, recorded as the sixth exception in CLAUDE.md and ARCHITECTURE §7. One transaction across modules cannot go through services. **No:** services that take a Prisma `tx` argument; it spreads one operation across four modules and adds a pattern the codebase does not have.
- **Yes:** on a clash keep the target `UserBook` and move the children. No reading, highlight or note is lost. **No:** drop the source data (loses user content); block the merge (the admin could not finish it).
- **Yes:** the source's open reading becomes `ABANDONED` when both are open. It keeps the data and respects the partial unique index. **No:** delete it.
- **Yes:** an `ol:` target is saved inside the merge through `CatalogService.saveForLibrary`. The admin can then merge into a book nobody added yet. It happens on an admin action, not on view, so the "persist only when a user adds a book" rule holds in spirit. **No:** local public targets only; it would leave the common case (Open Library has the book, search missed it) unusable.
- **Yes:** the Open Library target is saved first, outside the merge transaction. A later failure leaves a harmless public work that any user could have added. **No:** a compensating delete; **No:** passing a `tx` into `CatalogService`.
- **Yes:** reject only sets `REJECTED`; the work stays private and the creator keeps it. No reason text, no notification. **No:** a `rejectionReason` column; needs a migration for a 5-user app.
- **Yes:** only `PENDING` works can be acted on. A `REJECTED` book can be listed but not approved or merged later. **No:** reopening rejected books; add it if the admin ever needs it.
- **Yes:** list at `/admin` and detail at `/admin/manual-books/[workId]`; the avatar menu link already points at `/admin`. **No:** one page with a drawer; hard on mobile.
- **Yes:** the admin guard stays on the API; the web hides the routes with `notFound()` for non-admins. **No:** trusting the web check alone.
- **Yes:** approve emits nothing now; M10.3 adds the event and the notification in its own PR. **No:** a half-built notification here.
- **Yes:** e2e promotes the admin with SQL on the `_e2e` database. **No:** a seeded admin account in the app code.

## Risks

| Risk | Mitigation |
| --- | --- |
| Merge corrupts another user's library | One transaction, a pure merge plan with unit tests per rule, integration tests with real data for every clash case |
| Two admin actions on the same book at once | Each action re-reads `reviewStatus` inside the transaction with a conditional update (`WHERE reviewStatus = 'PENDING'`); the loser gets 409 |
| Reading `number` collision on renumbering | Renumber inside the transaction from the target's current maximum; the `userBookId + number` unique index fails the transaction on any miss |
| Admin merges into the wrong work | Confirm dialog names the target and the user count; merge is irreversible and the spec says so in the dialog copy |
| The session `role` is stale after a database change | `AdminGuard` reads `req.user.role` set by `SessionGuard`; the e2e helper promotes the user before signing in, and a test proves a promoted user reaches the queue |

## What is **not** in this spec

- `MANUAL_BOOK_APPROVED` notification (M10.3).
- Reject reason, undo, editing a book before approval.
- Merging authors or series, redirecting a merged work id.
- Admin role management, queue pagination, listing approved or merged books.

Each one, if it lands, goes in its own spec.
