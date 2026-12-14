# SPEC 32 — Annotation endpoints and the S8 Annotations tab (M6.2)

> **Status:** Implemented
> **Depends on:** SPEC 26, SPEC 27, SPEC 28, SPEC 31
> **Date:** 2026-12-09
> **Objective:** Let a user create, read, edit and delete highlights, bookmarks and their notes, with a per-item visibility lock, in a new Annotations tab on S8.

## Scope

**In:**

- `annotations` API module and the six routes of ARCHITECTURE §7.
- Zod schemas for requests and responses in `packages/shared/src/annotations.ts`.
- Position conversion when the book's edition changes.
- S8 Annotations tab: first tab and default tab.
- Annotation form (add and edit), note form, delete confirmations.
- Lock toggle on highlights, bookmarks and notes.
- "Add highlight" and "Add bookmark" in the Log progress modal (DESIGN S9).
- UI strings in English and Spanish.
- Unit, integration, web and e2e tests.

**Out of scope (for future specs):**

- Book-level "Visibility of this book's annotations" menu and "Hide from my profile" (M6.3).
- Review tab (M6.4). Home "Recent highlights" (M6.5).
- Reading another user's annotations (M8.2). Every route here is owner only.
- Favorite toggle (F2). Filters and search over annotations.
- A migration. The M6.1 tables are enough.

## Data model

No table changes.

### Position

- A write sends `page` or `percentBp`, never both.
- The API stores both when the saved edition has a page count. It computes the missing one with `Progress`.
- Without a page count, `page` is rejected (422 `PAGE_COUNT_UNKNOWN`) and `page` is stored null.
- `page` above the page count is 422 `PROGRESS_OUT_OF_RANGE`.
- Edition change: `percentBp` stays, `page` is recomputed (null without a page count). It runs in the same transaction as the reading conversion (SPEC 26).

### Requests

```ts
createAnnotationBody  { type, text?, page? | percentBp?, visibility? }
updateAnnotationBody  { text?, page?, percentBp?, visibility? }   // at least one
createNoteBody        { body, visibility? }
updateNoteBody        { body?, visibility? }                      // at least one
annotationListQuery   { cursor?, limit? }                          // 1-60, default 30
```

- `text`: required for `HIGHLIGHT`, forbidden for `BOOKMARK`. Trimmed, 1 to 5,000 characters.
- `body`: trimmed, 1 to 20,000 characters. Line breaks are kept.
- A `PATCH` with `text` on a bookmark is 422 `ANNOTATION_TEXT_NOT_ALLOWED` (new error code).

### Responses

```ts
visibilityState { visibility: InheritableVisibility, effective: Resolved, inherited: Resolved }
Resolved        { visibility: Visibility, source: 'ITEM' | 'ANNOTATION' | 'BOOK' | 'USER' }
note            { id, body, createdAt, updatedAt } & visibilityState
annotation      { id, type, page, percentBp, text, createdAt, updatedAt, notes: note[] } & visibilityState
annotationList  { items: annotation[], nextCursor: string | null }
```

- `effective` is `VisibilityResolver` on the stored values.
- `inherited` is the same call with the item set to `INHERIT`.
- Annotations are ordered by `percentBp`, then `createdAt`, then `id`. Notes are ordered by `createdAt`, then `id`. All notes of an annotation are returned.

## API

| Method | Path | Success | Errors |
| --- | --- | --- | --- |
| GET | `/v1/library/{id}/annotations` | 200 list | 404, 400 `VALIDATION_ERROR`, `INVALID_CURSOR` |
| POST | `/v1/library/{id}/annotations` | 201 annotation | 404, 400, 422 position codes |
| PATCH | `/v1/annotations/{id}` | 200 annotation | 404, 400, 422 |
| DELETE | `/v1/annotations/{id}` | 204 | 404 |
| POST | `/v1/annotations/{id}/notes` | 201 annotation | 404, 400 |
| PATCH | `/v1/notes/{id}` | 200 annotation | 404, 400 |
| DELETE | `/v1/notes/{id}` | 204 | 404 |

- 401 without a session.
- 404 `NOT_FOUND` for a missing, foreign or archived-book resource.
- Writes count against the `writes` rate limit bucket. `GET` has no bucket.
- Writes lock the `UserBook` row.

Layout follows the sessions pattern. `library` owns the routes, the ownership check and the row lock (`annotations.controller.ts`, `library-annotations.service.ts`). The new `modules/annotations` module owns the service, the repository and the pure rules.

## UI

### Annotations tab

- Header actions: "Add highlight" and "Add bookmark".
- Highlight: literal text in serif italic, 2px brass bar on the left, page marker, lock, then nested notes.
- Bookmark: page marker ("p. 80"), lock, then nested notes.
- Page marker: "p. N", or the percentage when `page` is null.
- Each item: "Add note", "Edit", "Delete". Each note: lock, "Edit", "Delete".
- A note longer than 6 rendered lines collapses, with "Read more" and "Show less".
- "Load more" while `nextCursor` is not null.
- Empty: "No highlights or bookmarks yet", with the two add buttons.
- Loading: skeleton of three items. Error: message and "Retry".

### Lock toggle

- Uses `LockToggle`. The label is "Private" or "Public".
- The next value is the opposite of `effective.visibility`.
- If the next value equals `inherited.visibility`, send `INHERIT`. Else send the value.
- Tooltip: "{Private|Public} — {source}". Source: "set on this item", "inherited from this highlight" / "bookmark", "inherited from this book", "inherited from your account".
- The change is optimistic. On failure it reverts and shows a toast.

### Forms

- Annotation form: text (highlight only), position with the page / percentage toggle.
- The position starts on the book's current progress, in the book's progress unit. Switching the unit there is not saved.
- No page count: percentage only, no toggle.
- Note form: one large text area.
- Dialog on desktop, full-screen sheet on mobile.
- Field errors sit under the field. A failed save keeps the typed text.
- Delete asks first. Deleting an annotation says that its notes go too.

### Log progress modal

- "Add highlight" and "Add bookmark" close the modal and open the annotation form.
- The form is prefilled with the valid position typed in the modal, else the current position.
- It works from Home, Library and Book detail.

## Implementation plan

1. Shared schemas, the new error code and their tests.
2. `annotations` domain: position, cursor and view mapping with `VisibilityResolver`, with unit tests.
3. Annotation routes (list, create, edit, delete) with integration tests: 401, foreign 404, archived 404.
4. Note routes with integration tests, including visibility inheritance.
5. Conversion on edition change, with integration tests. `ARCHITECTURE.md` §4 and §7 updates.
6. Web: Annotations tab, read only (list, load more, empty, loading, error, long-note collapse), with strings and tests.
7. Web: add, edit and delete for annotations and notes.
8. Web: lock toggle.
9. Web: Log progress modal actions.
10. e2e: `apps/e2e/tests/annotations.spec.ts`, `annotations.mobile.spec.ts`, an axe scan in `a11y.spec.ts`, helpers in `support/library-api.ts`, fixes in specs that assume Sessions is the default tab. Tick M6.2 in `ROADMAP.md`.

## Acceptance criteria

API:

- [x] Each route answers 401 without a session and 404 for another user's or an archived book's resource, writing nothing.
- [x] A highlight without text and a bookmark with text are rejected.
- [x] Text over 5,000 and a note over 20,000 characters are 400.
- [x] Position by page stores `percentBp`; position by percentage stores `page` when the edition has a page count.
- [x] The list is ordered by position and pages with `cursor`.
- [x] Changing the edition keeps `percentBp` and recomputes `page`.
- [x] `effective` and `inherited` follow item, annotation, book and account.
- [x] Deleting an annotation deletes its notes.

e2e (`pnpm --filter @verso/e2e exec playwright test annotations a11y`):

- [x] Add a highlight and a bookmark; both show in page order.
- [x] Add, edit and delete a note; a long note collapses and expands.
- [x] Edit and delete an annotation.
- [x] The lock flips the value, survives a reload and shows the inherited source.
- [x] Add a highlight from the Log progress modal.
- [x] Empty state, load error with retry, and Spanish copy.
- [x] Another user gets 404 and an anonymous visitor gets 401.
- [x] Mobile: the add form is full screen with no horizontal scroll.
- [x] Axe finds no violation on the tab, light and dark.
- [x] `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` pass.

### UI states: Annotations tab and its forms

- [x] **Normal:** highlights, bookmarks and notes render with locks and actions.
- [x] **Loading:** skeleton, no layout jump.
- [x] **Empty:** message and the two add buttons.
- [x] **Error:** message and "Retry"; a failed save keeps the typed text.
- [x] **Light theme:** tokens only.
- [x] **Dark theme:** tokens only.
- [x] **Mobile:** forms are full-screen sheets, no horizontal scroll.
- [x] **Tablet:** forms are dialogs, no horizontal scroll.
- [x] **Desktop:** forms are dialogs.

Integration and e2e tests need Postgres and Mailpit (`docker compose up -d`).

## Decisions

- **Yes:** `social` exports `VisibilityResolver` through `SocialModule`, the first piece of that module.
- **Yes:** the full-screen mobile form is pulled into F1 from F1.5.
- **Yes:** convert by percentage on edition change, like reading progress.
- **No:** keep the typed page. It can exceed the new page count.
- **Yes:** the lock stores `INHERIT` when the new value equals the inherited one.
- **No:** a three-option menu. DESIGN says toggle.
- **Yes:** each note has its own lock.
- **Yes:** 5,000 / 20,000 characters and 30 annotations per page.
- **No:** paging notes. All notes travel with their annotation.
- **Yes:** every write returns the whole annotation. A visibility change also moves its notes' values.
- **Yes:** order by `percentBp`. It matches page order and covers books without pages.

## What is **not** in this spec

- Book-level privacy, reviews, Home highlights, public reads and favorites.
