# SPEC 22 — Library screen (M4.4)

> **Status:** Implemented
> **Depends on:** SPEC 03, SPEC 04, SPEC 05, SPEC 06, SPEC 11, SPEC 14, SPEC 18, SPEC 19, SPEC 20, SPEC 21
> **Date:** 2026-12-08
> **Amended after manual testing and review (2026-12-08):** the page has a "Back" button, and the cover is only the saved edition's; without one the generated cover shows, never another edition's.
> **Objective:** Let a signed-in user browse their library on `/library`, with status tabs, a tag filter, sorting, a grid or list view and a quick status change.

## Why this spec exists

M4.2 and M4.3 save books and change their status. No screen lists them, and `GET /v1/library` does not exist.

DESIGN S7 depends on features that later tasks build: tag management (M4.5), book detail (M5.4), the Home empty state (M5.5) and hiding a book (M6.3). This spec says what S7 does until then.

The scope is larger than the usual PR (shared contract, one endpoint and one screen). The user chose one spec and one PR. Each implementation step is commitable on its own.

## Scope

**In:**

- `GET /v1/library` with status filter, tag filter, six sorts and cursor pages.
- The same response carries the tab counts, the library total and the user's tags.
- Shared contract for the query and the response.
- Web page `/library` with header, view toggle, sort menu, "Add book" button, status tabs and tag chips.
- Grid view and list view, with "Load more".
- Grid card overlay and a quick menu that changes the status.
- Skeleton, empty and error states, in EN and ES.
- A "Back" button above the header, as on S2, S3, S5 and S6 (SPEC 18). It goes back in history, or to Home.
- Doc updates: `ARCHITECTURE.md` §7 and §8, `docs/DESIGN.md` S7, and `ROADMAP.md` (tick M4.4, amend M4.5 and M6.3).

**Out of scope (for future specs):**

- Tag create, rename, recolor and delete, `PUT /v1/library/{id}/tags`, tags in the quick menu and the "Manage tags" link (M4.5).
- "Hide from profile" in the quick menu (M6.3).
- Book detail S8 and `GET /v1/library/{id}` (M5.4). A card opens the work page until then.
- Rating input (M5.4) and progress logging (M5.2, M5.3).
- The Home empty state and "Import from Goodreads" (M5.5, M11).
- Archive, restore and delete (M4.6).
- A sort direction control, bulk actions and search inside the library.
- A status control in the list view.
- Another user's library (M8.2).
- Playwright e2e for this screen.

## Data model

No migration. The tables come from SPEC 14 and SPEC 19.

### Shared contract

```ts
// packages/shared/src/library.ts
export const LIBRARY_SORTS = ['added', 'title', 'author', 'rating', 'progress', 'finished'] as const;

export const libraryQuerySchema = z.object({
  status: bookStatusSchema.optional(), // omitted: all statuses
  tags: /* comma-separated tag UUIDs, at most 50 */ .optional(),
  sort: z.enum(LIBRARY_SORTS).default('added'),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(60).default(24),
});

export const libraryTagSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  color: tagColorSchema,
});

export const libraryItemSchema = libraryStatusSchema.extend({
  workRef: workRefSchema,              // local work id
  title: z.string(),
  authors: z.array(z.string()),        // names, by WorkAuthor.position
  coverUrl: z.string().nullable(),
  rating: z.number().int().min(0).max(100).nullable(),
  hiddenFromProfile: z.boolean(),
  addedAt: z.iso.datetime(),
  finishedOn: z.iso.date().nullable(), // latest FINISHED reading that has a date
  progress: z
    .object({
      percentBp: z.number().int().min(0).max(10000),
      unit: progressStyleSchema,       // PAGES or PERCENT, already resolved
      currentPage: z.number().int().nullable(),
      pageCount: z.number().int().nullable(),
    })
    .nullable(),
  tags: z.array(libraryTagSchema),     // by name
});

export const libraryResponseSchema = z.object({
  items: z.array(libraryItemSchema),
  nextCursor: z.string().nullable(),
  counts: /* { ALL, READING, READ, WANT_TO_READ, ABANDONED } */,
  total: z.number().int().min(0),
  tags: z.array(libraryTagSchema),     // every tag of the user, by name
});
```

### `GET /v1/library`

- Guard: `SessionGuard`. As other reads without a bucket, it has no rate limit.
- It returns only the session user's books. Archived books never appear, and no count includes them.
- Errors: `401 UNAUTHENTICATED`, `400 VALIDATION_ERROR`, `400 INVALID_CURSOR`.

Filters and counts:

- `tags` matches a book that has **any** of the given tags.
- A tag id that is unknown or belongs to another user matches nothing.
- `counts` follow the tag filter. They ignore `status`.
- `total` ignores both filters.

Sorts have one fixed direction:

| `sort` | Order | Books without the value |
| --- | --- | --- |
| `added` | `addedAt`, newest first | None |
| `title` | `Work.title`, A to Z | None |
| `author` | Last word of the first author's name, then the full name, then title, A to Z | Last |
| `rating` | Highest first | Last |
| `progress` | Highest percentage first | Last |
| `finished` | Latest finish date first | Last |

- Text order ignores case and accents (ICU collation).
- Every sort ends with `addedAt` descending and then `id`, so the order is stable.
- The cursor is opaque and holds an offset.

Item rules:

- `title` is the work title.
- `coverUrl` is the cover of the saved edition, else null (the web draws the generated cover). The endpoint never calls Open Library.
- `progress` is set only when the status is `READING` and an `IN_PROGRESS` reading exists.
- The preferred unit is `UserBook.progressStyle`, else `User.progressStyle`. `unit` is `PAGES` only when that is the preference and both `currentPage` and `pageCount` exist.
- `readCount` counts FINISHED readings.

### Modules

```
apps/api/src/modules/library/
├─ library.controller.ts          adds GET
├─ library-list.service.ts
├─ library-list.repository.ts     read-only join
└─ domain/
   ├─ library-cursor.ts
   └─ library-progress.ts         resolves the progress unit
```

`LibraryListRepository` reads `Work`, `Edition`, `Author`, `WorkAuthor`, `Reading`, `Tag` and `UserBookTag` in one query path. It never writes. This is a recorded exception to the cross-module rule, because filtering, sorting and paging happen in the database. `ARCHITECTURE.md` §7 states it.

### Web

```
apps/web/src/app/(app)/library/page.tsx
apps/web/src/features/library/
├─ LibraryPage.tsx  LibraryHeader.tsx  LibraryFilters.tsx
├─ LibraryGrid.tsx  LibraryCard.tsx  LibraryList.tsx  LibraryRow.tsx
├─ LibrarySkeleton.tsx
├─ library-params.ts     reads and writes the URL
├─ library-view.ts       localStorage
└─ use-library.ts        infinite query
   also: LibraryLoading, LibraryRating, LoadMore, CardMenu, ViewToggle, library-cache,
   library-format, library-layout, use-focus-after-leave
```

State:

- The URL holds `status`, `tags` and `sort`, with the API values. A default value is left out.
- An invalid URL value counts as the default.
- A change of tab, tag or sort replaces the history entry. A tab change keeps the tags and the sort.
- The view is `grid` or `list` in `localStorage` under `verso:library-view:v1`. Default: `grid`. It also works when storage is not available.
- `queryKeys.library(status, tags, sort)` starts with `'library'`.
- A successful add or status change anywhere marks every `library` query stale.

## Screen behavior

### Header and filters

- A "Back" button above the header, also in the loading state.
- "Library" and the total, with plural forms ("1 book", "2 books").
- View toggle with two buttons, "Grid" and "List", each with an icon and a text label. The active one has `aria-pressed`.
- Sort menu: Date added, Title, Author, Rating, Progress, Date finished.
- "Add book" goes to `/search`.
- Tabs in this order: Reading, Read, Want to read, Abandoned, All. Each shows its count. The default is All.
- Tag chips under the tabs, multi-select, with the existing `TagChip`. The row is hidden when the user has no tags.

### Grid

- Columns: 2 on mobile, 4 on tablet, 6 on desktop.
- A card shows the cover, which links to the work page. The link name includes the title and the author.
- `READING` books with progress have a 3px progress bar under the cover.
- A `×N` mark shows from 2 finished readings, with the screen-reader text "Read N times".
- A hidden book has a small lock mark with the screen-reader text "Hidden from your profile".
- On devices with hover, hover or keyboard focus shows an overlay with title, author, rating and a "more" button.
- On devices without hover, there is no overlay. The "more" button is always visible on the cover, with a 44px target.
- The "more" button opens the four statuses, with the current one checked. Its name includes the title.
- An unrated book shows no rating.

### List

- A row shows cover, title, author, status, progress, rating, tags, date and the lock mark. The row links to the work page.
- Below 768px a row shows cover, title, author, status, progress and the lock mark.
- From 768px to 1199px all fields show, stacked. From 1200px they sit in columns.
- Progress reads "p. 150 of 300" or "50%".
- The date is the finish date when the sort is `finished`, else the date added. It has a label ("Added", "Finished"). A missing finish date shows a dash with the screen-reader text "Date unknown".
- Ratings use the user's `ratingStyle`, with the decimal separator of the locale.
- Dates use the locale. `addedAt` shows as a date in `User.timeZone`.

### Quick status change

- It reuses `use-change-status.ts`, with the same toasts as SPEC 21 and no optimistic update.
- Picking the current status sends no request.
- While pending, the "more" button of that card is disabled and `aria-busy` is set.
- On success the library data reloads. A book that no longer matches the tab leaves it, and the counts change.
- If the card leaves, the focus moves to the next card, else the previous one, else the active tab.
- `NOT_FOUND` also reloads the library.

### Loading, empty and error

| State | Behavior |
| --- | --- |
| First load | Skeleton of header, tabs and the stored view |
| Tab, tag or sort change | Header and tabs stay, the list area shows its skeleton |
| `total` is 0 | Heading "Your library is empty", text "Add a book to start.", button "Add book" |
| Empty tab, no tag filter | Heading "No books in {status}", text "Books with this status show here.", button "Add book" |
| Empty result with a tag filter | Heading "No books match these tags", text "Try another tab or clear the filter.", button "Clear tags" |
| First load fails | `ErrorState` with Retry |
| "Load more" fails | Loaded books stay, with a message and Retry under them |

ES strings are written during implementation and checked by the user.

## Implementation plan

1. Add the query and response schemas to `packages/shared`, with tests. Verify: `pnpm typecheck && pnpm test`.
2. Add `library-cursor.ts` and `library-progress.ts`, with unit tests. Verify: `pnpm --filter api test`.
3. Add `LibraryListRepository`, `LibraryListService` and `GET /v1/library` with `added` and `title` sorts, status filter, counts and total, with HTTP tests. Verify: `pnpm --filter api test`.
4. Add the tag filter, the `tags` field and the other four sorts, with integration tests. Verify: `pnpm --filter api test`.
5. Add `library-params.ts`, `use-library.ts`, the query key and the page with header, tabs, grid covers, skeleton, empty and error states, and EN and ES strings. Verify: open `/library` with `pnpm dev`.
6. Add the sort menu, the tag chips and "Load more", with component tests. Verify: change tab and sort, then reload.
7. Add the list view and the view toggle. Verify: switch views and reload.
8. Add the card marks, the overlay and the quick menu, with focus handling and cache invalidation. Verify: change a status from a card with mouse, keyboard and touch emulation.
9. Update `ARCHITECTURE.md`, `docs/DESIGN.md` and `ROADMAP.md`. Run `pnpm lint && pnpm typecheck && pnpm test`.

Integration tests need Postgres (`docker compose up -d`). Manual checks need `pnpm dev` and an onboarded session with saved books. No UI creates tags, ratings or progress yet, so manual checks of those need rows inserted by hand.

## Acceptance criteria

Endpoint:

- [x] Without a session the request returns `401`.
- [x] Another user's books and tags never appear in `items`, `counts`, `total` or `tags`.
- [x] Archived books appear in none of `items`, `counts` or `total`.
- [x] `status` filters the items and does not change `counts` or `total`.
- [x] Two tag ids return books that have either one, each book once.
- [x] `counts` follow the tag filter and `total` does not.
- [x] A foreign tag id returns no books and no error.
- [x] Each of the six sorts gives the order in the sort table, with missing values last.
- [x] "Juan Rulfo" sorts under R, and "Ángel" sorts with A.
- [x] Following `nextCursor` returns every book once, with no cursor after the last page.
- [x] A bad cursor returns `400 INVALID_CURSOR`. A bad `status`, `sort`, `tags` or `limit` returns `400 VALIDATION_ERROR`.
- [x] `coverUrl` is the saved edition's cover or null, never another edition's.
- [x] `progress` is null for every status except `READING`.
- [x] `unit` is `PERCENT` when the page count or the current page is missing.
- [x] The book's `progressStyle` wins over the user's.
- [x] The number of database queries does not grow with the number of books.
- [x] The request makes no call to the catalog provider.

Web:

- [x] `/library` opens on All, sorted by date added, in grid view.
- [x] Tab, tags and sort survive a reload and are in the URL.
- [x] The view survives a reload and is not in the URL.
- [x] A user without tags sees no chip row.
- [x] A card and a row open the work page of the saved work.
- [x] A quick change from the Reading tab removes the book and updates the counts.
- [x] After an add or a status change on a catalog page, `/library` shows it on the next visit.
- [x] Tabs, chips, sort, view toggle, cards and quick menu work with the keyboard only, with a visible focus ring.
- [x] No button is nested inside a link.
- [x] Reduced motion removes the overlay animation.
- [x] No "Manage tags" link, no tag actions and no hide action exist.
- [x] New UI strings come from `packages/i18n`, no component uses a raw hex color, and no emoji appears.

Docs and checks:

- [x] `ARCHITECTURE.md` §7 records the read-only join, and §8 describes the query, the response and the errors.
- [x] `docs/DESIGN.md` S7 matches this spec.
- [x] `ROADMAP.md` ticks M4.4, adds tag assignment, quick-menu tags and "Manage tags" to M4.5, and adds the quick-menu hide action to M6.3.
- [x] `pnpm lint && pnpm typecheck && pnpm test` pass.

### UI states: S7 library, grid view

- [x] **Normal:** header, tabs with counts, chips and cards with their marks.
- [x] **Loading:** cover-shaped skeletons, with no layout jump.
- [x] **Empty:** each of the three empty states shows its text and button.
- [x] **Error:** first load and "Load more" failures can both be retried.
- [x] **Light theme:** overlay, marks and lock are legible on any cover and use tokens.
- [x] **Dark theme:** overlay, marks and lock are legible on any cover and use tokens.
- [x] **Mobile:** 2 columns, visible "more" button, tabs scroll inside their row, no page scroll sideways in EN and ES.
- [x] **Tablet:** 4 columns.
- [x] **Desktop:** 6 columns, overlay on hover and focus.

### UI states: S7 library, list view

- [x] **Normal:** rows with all fields of their width.
- [x] **Loading:** row-shaped skeletons.
- [x] **Empty:** same three states as the grid.
- [x] **Error:** same as the grid.
- [x] **Light theme:** legible with tokens.
- [x] **Dark theme:** legible with tokens.
- [x] **Mobile:** reduced fields, no horizontal scroll with a long title.
- [x] **Tablet:** stacked fields, no horizontal scroll.
- [x] **Desktop:** fields in columns.

## Decisions

- **Yes:** one spec and one PR. Chosen by the user over two PRs.
- **Yes:** the quick menu changes the status only. No endpoint exists for tags or hiding.
- **No:** pulling tag assignment or hiding into this task.
- **Yes:** build the tag filter now, and hide the row for a user without tags.
- **No:** doing M4.5 first, or leaving the filter to M4.5.
- **Yes:** cards open the work page until S8 exists.
- **No:** cards without a link.
- **Yes:** a simple library empty state. The Home one belongs to M5.5.
- **Yes:** "Load more" with URL state. It follows the §8 list convention and the search screen.
- **No:** infinite scroll, or loading everything.
- **Yes:** counts, total and tags in the list response. One request draws the screen.
- **No:** a summary endpoint.
- **Yes:** tag match is "any". More chips never lead to a dead end.
- **Yes:** a read-only join in the library module.
- **No:** loading all books and sorting in memory.
- **Yes:** an offset cursor. Keyset pages over six sorts with null values cost more than they give at this size.
- **Yes:** All and date added as defaults, with fixed directions.
- **Yes:** author sort by the last word of the name. No migration is needed.
- **No:** stripping leading articles from titles.
- **Yes:** the saved edition's cover only. Borrowing another cover showed the user an edition they did not choose.
- **No:** a migration for a work cover, or provider calls per list.
- **Yes:** a visible "more" button on touch devices.
- **No:** tap to reveal the overlay.
- **Yes:** the list date follows the sort.
- **Yes:** progress only for `READING` books.
- **Yes:** reload after a quick change, so tabs and counts stay true.
- **Yes:** text labels on the view toggle. The prototype has icons only, and `CLAUDE.md` asks for labels.
- **Yes:** "Date finished" is a sort, as DESIGN says. The prototype omits it.
- **Yes:** a "Back" button, asked for after manual testing.
- **Yes:** the lock mark is an icon with screen-reader text. DESIGN asks for a small lock.
- **No:** reserving a tag row in the skeleton. The page cannot know of tags before the data arrives.

## Risks

| Risk | Mitigation |
| ---- | ---------- |
| The join is raw SQL where Prisma cannot express a sort, so a schema rename does not break the build | The SQL stays in one repository, uses parameters, and every sort has an integration test |
| A book changes between two pages, so the offset skips or repeats one | The web drops duplicate `userBookId` values. A change reloads all pages |
| The ICU collation is missing on a database | Postgres 16 and Neon ship ICU. The sort test fails early if not |
| The last word is not the surname ("García Márquez") | Accepted. A sort name can come with manual books or later |
| Rating and progress sorts look idle until M5 | Accepted. Tests cover them with inserted rows |

## What is **not** in this spec

- Tag management, tag assignment and the "Manage tags" link.
- Hiding a book, archive and delete.
- Book detail, rating input, progress logging and sessions.
- The Home screen and Goodreads import.
- Sort direction, bulk actions and library search.
- Other users' libraries.
