# SPEC 24 — Archive, restore and delete books (M4.6)

> **Status:** Implemented
> **Depends on:** SPEC 03, SPEC 06, SPEC 12, SPEC 18, SPEC 19, SPEC 20, SPEC 21, SPEC 22, SPEC 23
> **Date:** 2026-12-08
> **Objective:** Let a signed-in user archive a book, restore it, or delete it permanently from their library.

## Why this spec exists

`UserBook.archivedAt` exists since SPEC 19, and every read already leaves archived books out. Nothing sets it.

DESIGN puts "Remove from library" on S8, which M5.4 builds. This spec puts the action on S7 and S3 until then.

`POST /v1/library` answers `409` for an archived book (SPEC 20), but the catalog screens show it as not saved. This spec gives that user a way forward.

The scope is larger than the usual PR (four endpoints, a dialog on two screens and a new Settings section). It stays one spec and one PR. Each implementation step is commitable on its own.

## Scope

**In:**

- `POST /v1/library/{id}/archive`, `POST /v1/library/{id}/restore` and `DELETE /v1/library/{id}`.
- `GET /v1/library/archived` with cursor pages.
- Error code `BOOK_ARCHIVED` on `POST /v1/library`.
- "Remove from library" dialog, opened from the S7 grid card menu and from the work page of a saved book.
- "Book archived" toast with Undo.
- "Restore" dialog after an add of an archived book.
- Web route `/settings/data` with the archived books, restore and delete permanently.
- EN and ES strings, and tests.
- Doc updates: `ARCHITECTURE.md` §7 and §8, `docs/DESIGN.md` S3, S7, S8 and S13, `CLAUDE.md` (the module exception) and `ROADMAP.md` (tick M4.6).

**Out of scope (for future specs):**

- Book detail S8 (M5.4). It reuses the dialog.
- Import and export in Settings → Data (M11).
- Cascades for sessions (M5.2), annotations and notes (M6.1) and reviews (M6.4). Each of those tasks adds its own.
- A remove action in the S7 list view or in search, author and series rows.
- Bulk archive or delete, and undo of a permanent delete.
- Automatic cleanup of old archived books.
- Playwright e2e for "archive and restore" (M12.4).

## Data model

No migration. `UserBook.archivedAt` comes from SPEC 19. `Reading` and `UserBookTag` already cascade on a `UserBook` delete.

### Shared contract

```ts
// packages/shared/src/library.ts
export const archivedQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(60).default(24),
});

export const archivedItemSchema = z.object({
  userBookId: z.string().uuid(),
  workRef: workRefSchema,        // local work id
  title: z.string(),
  authors: z.array(z.string()),  // names, by WorkAuthor.position
  coverUrl: z.string().nullable(),
  archivedAt: z.iso.datetime(),
});

export const archivedResponseSchema = z.object({
  items: z.array(archivedItemSchema),
  nextCursor: z.string().nullable(),
});
```

Changes in `packages/shared/src/problem.ts`:

- New code `BOOK_ARCHIVED`.
- `problemSchema` gets `userBookId: z.string().uuid().optional()`. Only `BOOK_ARCHIVED` sends it.

`ApiException` and `ProblemJsonFilter` pass `userBookId` through.

### Endpoints

| Method and path | Body | Success |
| --- | --- | --- |
| `GET /v1/library/archived` | None | `200` `archivedResponseSchema` |
| `POST /v1/library/{id}/archive` | None | `200` `libraryStatusSchema` |
| `POST /v1/library/{id}/restore` | None | `200` `libraryStatusSchema` |
| `DELETE /v1/library/{id}` | None | `204` |

- Guards: `SessionGuard`, `UserThrottlerGuard` and the global `OriginGuard`.
- The three writes use the `writes` bucket. `GET` has no rate limit.
- Every query is scoped to the session user.
- The list orders by `archivedAt`, newest first, then by id. `limit` is 1 to 60, default 24.
- The list covers follow the same rule as `GET /v1/library` (SPEC 22).

Errors:

| Case | Answer |
| --- | --- |
| No session | `401 UNAUTHENTICATED` |
| Missing or wrong `Origin` on a write | `403 ORIGIN_NOT_ALLOWED` |
| Invalid `{id}` or query | `400 VALIDATION_ERROR` |
| Bad cursor | `400 INVALID_CURSOR` |
| Unknown or foreign book on archive, restore or delete | `404 NOT_FOUND` |
| Over the rate limit | `429 RATE_LIMITED` |
| `POST /v1/library` for an archived work of the user | `409 BOOK_ARCHIVED` with `userBookId` |
| `POST /v1/library` for an active work of the user | `409 BOOK_ALREADY_IN_LIBRARY` (unchanged) |

### Write rules

- Archive sets `archivedAt` to now. On an archived book it returns `200`, writes nothing and keeps the first date.
- Restore only clears `archivedAt`. Status, edition, rating, readings, tags and `addedAt` stay. On an active book it returns `200` and writes nothing.
- Delete removes the `UserBook`, its readings and its tag links. It keeps the tags and the shared catalog rows. It works on active and archived books.
- A second delete of the same book returns `404`.
- Each write runs in one transaction and locks the `UserBook` row, archived or not.
- The add checks for an archived book before it saves catalog rows. An add that loses on the unique index reads the book again and picks the right code.
- `PATCH`, the lifecycle actions and `PUT .../tags` still answer `404` for an archived book.

### Modules

```
apps/api/src/modules/library/
├─ library.controller.ts       adds GET archived, POST :id/archive, POST :id/restore, DELETE :id
├─ library.service.ts          archive, restore, remove, BOOK_ARCHIVED on add
├─ library.repository.ts       lock of any owned book, set and clear archivedAt, delete
├─ library-list.service.ts     archived list
├─ library-list.repository.ts  archived query
└─ domain/                     archived cursor, with unit tests
```

`LibraryListRepository` also serves `GET /v1/library/archived`, read only. `CLAUDE.md` and `ARCHITECTURE.md` §7 record the wider exception.

`GET archived` must stay declared before any future `GET :id` (M5.4).

### Web

```
apps/web/src/app/(app)/settings/data/page.tsx
apps/web/src/features/library/
├─ RemoveBookDialog.tsx        two steps, also used from Settings → Data
├─ RestoreBookDialog.tsx       after BOOK_ARCHIVED
├─ use-remove-book.ts          archive, restore, delete
├─ CardMenu.tsx                adds "Remove from library"
└─ LibraryControl.tsx          renders RestoreBookDialog
apps/web/src/features/works/WorkPage.tsx        "Remove from library" button
apps/web/src/features/archived/                 list, row, skeleton, query hook
apps/web/src/features/settings/SettingsShell.tsx adds the "Data" section
```

- `queryKeys.archived` is `['archived']`.
- A successful archive, restore or delete marks every `library` query, `tags`, `archived` and the catalog views stale.

## Screen behavior

### "Remove from library" dialog

Step 1:

- Title "Remove from library", with the book title in the text.
- Text: "Archive hides the book everywhere. You can restore it in Settings → Data."
- "Archive" (primary), "Delete permanently" (danger) and "Cancel".

Step 2, only for delete:

- Title "Delete permanently?".
- Text: "This removes "{title}" with its reading history, rating and tags. You cannot undo it."
- "Delete permanently" (danger) and "Back". The focus starts on "Back".
- "Back" returns to step 1.

From Settings → Data the dialog opens on step 2, with "Cancel" in place of "Back".

Both steps:

- Escape and the close button close the dialog without a change, and the focus returns to the element that opened it.
- While a request runs, the buttons do nothing, the dialog stays open and `aria-busy` is set.
- A failure keeps the dialog open, with a toast.
- There is no optimistic update.

### Results

- Archive shows the toast "Book archived" with "Undo". Undo calls restore and shows "Book restored".
- Delete shows the toast "Book deleted".
- Both keep the user on the same screen.

| Failure | Toast (EN) |
| --- | --- |
| `NOT_FOUND` | "This book is no longer in your library", the dialog closes and the data reloads |
| `RATE_LIMITED` | the existing `common.rateLimited` |
| Archive, anything else | "We could not archive the book. Try again." |
| Delete, anything else | "We could not delete the book. Try again." |
| Restore, anything else | "We could not restore the book. Try again." |

### S7: card menu

- "Remove from library" is the last item, after a separator under "Manage tags".
- It closes the menu and opens the dialog.
- After the card leaves, the focus moves as for a status change that removes a card (SPEC 22).
- The list view gets no new action.

### S3: work page

- A saved book shows a quiet "Remove from library" text button in the user block, under the add-to-library control.
- A book that is not saved shows no button.
- After archive or delete, the control becomes the add button and takes the focus.
- The edition on screen does not change by itself.

### "Restore" dialog

- It opens when an add answers `BOOK_ARCHIVED`, on every screen with the add control. No error toast shows.
- Title "You archived this book". Text: "Restore "{title}" with its status, history and tags."
- "Restore" (primary) and "Cancel".
- Restore ignores the status picked in the add. It shows "Book restored", and the control shows the stored status.
- "Cancel" changes nothing and returns the focus to the add button.

### Settings → Data

- The sub-navigation gets a "Data" entry after "Tags". `/settings` still redirects to `/settings/tags`.
- Heading "Data", then the subheading "Archived books" and the text "Hidden from your library. Restore a book to bring it back."
- One row per book: cover, title, authors, "Archived {date}", "Restore" and "Delete permanently".
- The date follows the active locale and the user's time zone.
- The accessible names of the two buttons include the title.
- A row does not link anywhere.
- "Load more" loads the next page.
- Restore removes the row and shows "Book restored". The focus moves to the next row, else the previous one, else the subheading.
- Delete opens the dialog on step 2. The focus after a delete follows the same rule.
- While a row saves, its buttons do nothing and `aria-busy` is set. Other rows keep working.

| State | Behavior |
| --- | --- |
| Loading | Row-shaped skeletons with cover rectangles |
| Empty | Heading "No archived books", text "Books you archive show here.", action "Go to library" |
| Load error | `ErrorState` with Retry |

ES strings are written during implementation and checked by the user.

## Implementation plan

1. Add the archived schemas, `BOOK_ARCHIVED` and `userBookId` in `problemSchema` to `packages/shared`, with tests. Pass `userBookId` through `ApiException` and `ProblemJsonFilter`. Verify: `pnpm typecheck && pnpm test`.
2. Add archive and restore to repository, service and controller, with HTTP tests. Verify: `pnpm --filter api test`.
3. Add `DELETE /v1/library/{id}`, with HTTP, cascade and concurrency tests. Verify: `pnpm --filter api test`.
4. Return `BOOK_ARCHIVED` from the add, with HTTP tests. Verify: `pnpm --filter api test`.
5. Add `GET /v1/library/archived` with its cursor, unit and HTTP tests. Verify: `pnpm --filter api test`.
6. Add `use-remove-book`, `RemoveBookDialog` and the Undo toast, wired to the card menu, with component tests. Verify: archive and undo with `pnpm dev`.
7. Add the button on the work page, with component tests. Verify: archive and delete a book from S3.
8. Add `RestoreBookDialog` to `LibraryControl`, with component tests. Verify: add an archived book from search.
9. Add `/settings/data`, the sub-navigation entry and the three states, with component tests. Verify: restore and delete from the list.
10. Update `ARCHITECTURE.md` §7 and §8, `docs/DESIGN.md` S3, S7, S8 and S13, `CLAUDE.md` and `ROADMAP.md`. Run `pnpm lint && pnpm typecheck && pnpm test`.

Integration tests need Postgres (`docker compose up -d`). Manual checks need `pnpm dev` and an onboarded session with saved books.

## Acceptance criteria

Endpoints:

- [x] All four routes return `401` without a session, and the three writes return `403` without a correct `Origin`.
- [x] Archive, restore and delete of another user's book or an unknown id return `404` and change nothing.
- [x] A malformed `{id}` returns `400`.
- [x] An archived book is absent from `GET /v1/library`, its counts and its total, and from `libraryStatus` in catalog responses.
- [x] A second archive returns `200` and keeps the first `archivedAt`.
- [x] A restore of an active book returns `200` and changes no row.
- [x] A restored book has the same status, edition, rating, readings, tags and `addedAt` as before.
- [x] A delete removes the book, its readings and its tag links, and keeps the tags, work, edition and authors.
- [x] A delete works on an active and on an archived book, and a second delete returns `404`.
- [x] After a delete, the same work can be added again.
- [x] All three writes count against the `writes` bucket.
- [x] An add of an archived work returns `409 BOOK_ARCHIVED` with the right `userBookId` and writes nothing.
- [x] An add of an active work still returns `409 BOOK_ALREADY_IN_LIBRARY`, without `userBookId`.
- [x] The archived list returns only the session user's archived books, newest first.
- [x] Two pages of the archived list have no repeated or missing book, and a bad cursor returns `400 INVALID_CURSOR`.

Web:

- [x] The card menu and the work page of a saved book open the dialog.
- [x] "Delete permanently" in step 1 sends no request until the second confirmation.
- [x] Escape and "Cancel" change nothing and return the focus to the opener.
- [x] Undo in the toast brings the book back without a page reload.
- [x] An add of an archived book opens the "Restore" dialog, and restore shows the stored status.
- [x] `/settings/data` restores and deletes a book, and the row leaves without a lost focus.
- [x] Each failure in this spec shows its message in EN and ES.
- [x] Dialogs, menu item, button and list work with the keyboard only, with a visible focus ring.
- [x] New UI strings come from `packages/i18n`, no component uses a raw hex color, and no emoji appears.

Docs and checks:

- [x] `ARCHITECTURE.md` §8 describes the four routes and `BOOK_ARCHIVED`, and §7 records the wider exception.
- [x] `CLAUDE.md` records the wider exception.
- [x] `docs/DESIGN.md` S3, S7, S8 and S13 match this spec.
- [x] `ROADMAP.md` ticks M4.6.
- [x] `pnpm lint && pnpm typecheck && pnpm test` pass.

### UI states: "Remove from library" and "Restore" dialogs

- [x] **Normal:** title, text and actions as described.
- [x] **Loading:** buttons do nothing and `aria-busy` is set while the request runs.
- [x] **Empty:** N/A, a dialog always has a book.
- [x] **Error:** a toast shows, and the dialog stays open except on `NOT_FOUND`.
- [x] **Light theme:** all text and buttons are legible and use tokens.
- [x] **Dark theme:** all text and buttons are legible and use tokens.
- [x] **Mobile:** the dialog fits, with 44px targets and a long title that wraps.
- [x] **Tablet:** the dialog is centered with no horizontal scroll.
- [x] **Desktop:** the dialog is centered with no horizontal scroll.

### UI states: S7 card menu and S3 button

- [x] **Normal:** the menu item and the button show for a saved book.
- [x] **Loading:** N/A, both appear only with loaded book data.
- [x] **Empty:** N/A, no saved book means no menu item and no button.
- [x] **Error:** failures show in the dialog flow.
- [x] **Light theme:** both are legible and use tokens.
- [x] **Dark theme:** both are legible and use tokens.
- [x] **Mobile:** the item and the button have 44px targets, with no horizontal scroll.
- [x] **Desktop:** the card overlay behaves as before.

### UI states: Settings → Data

- [x] **Normal:** headings, rows with cover, title, authors, date and two actions, and "Load more".
- [x] **Loading:** row-shaped skeletons, with no layout jump.
- [x] **Empty:** "No archived books", its text and "Go to library".
- [x] **Error:** a load failure can be retried, and each write failure shows its message.
- [x] **Light theme:** all states are legible and use tokens.
- [x] **Dark theme:** all states are legible and use tokens.
- [x] **Mobile:** top tabs, actions wrap under the book, and no horizontal scroll with a long title in EN and ES.
- [x] **Tablet:** left sub-navigation, no horizontal scroll.
- [x] **Desktop:** left sub-navigation, content within 1200px.

## Decisions

- **Yes:** the action sits in the S7 card menu and on the work page until S8 exists.
- **No:** only one of the two places.
- **Yes:** a text button on the work page. The shared add control stays the same on other screens.
- **No:** a status dropdown item, or a "more" menu on the work page.
- **Yes:** `409 BOOK_ARCHIVED` and a "Restore" dialog.
- **No:** a silent restore with the new status, or an archived state in catalog responses.
- **No:** a toast for the restore offer. It disappears after 4 seconds.
- **Yes:** restore brings everything back as it was.
- **No:** a new `addedAt`, or applying the status picked in the add.
- **Yes:** a second confirmation step for delete.
- **No:** typing the title. It is painful on phones.
- **Yes:** delete also from the archived list.
- **Yes:** repeated archive and restore return `200`. Double clicks and two tabs show no error.
- **Yes:** two buttons in step 1.
- **No:** a radio choice with "Continue".
- **Yes:** the delete text names only the data that exists now. M5 and M6 extend it.
- **Yes:** `GET /v1/library/archived` with cursor pages, per the §8 list convention.
- **No:** one unbounded list.
- **Yes:** widen the `LibraryListRepository` exception to the archived list.
- **No:** a new batch summary method in the catalog module.

## Risks

| Risk | Mitigation |
| ---- | ---------- |
| A permanent delete cannot be recovered | Second confirmation, with the focus on "Back" |
| M5 and M6 add tables and forget the cascade or the text | "Out of scope" names each task, and the delete test is the place to extend |
| A delete races a status change or a tag change | All lock the `UserBook` row. A concurrency test covers it |
| The Undo toast closes after 4 seconds | Settings → Data restores the book at any time |
| On a phone, Settings is reached only through "Manage tags" until M8 | The Settings tabs show "Data" there, and the add of an archived book offers restore |
| `archived` is read as a book id by a future `GET :id` | The route order is noted for M5.4 |

## What is **not** in this spec

- Book detail S8.
- Import or export.
- Cascades for tables that do not exist yet.
- Remove actions in the list view or in catalog rows.
- Bulk actions, undo of a delete or automatic cleanup.
