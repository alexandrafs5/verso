# SPEC 33 — Book-level privacy menu (M6.3)

> **Status:** Implemented
> **Depends on:** SPEC 22, SPEC 28, SPEC 32
> **Date:** 2026-12-10
> **Objective:** Let a reader hide a book from their profile and set the default visibility of its annotations, from the book detail menu and (hide only) the library quick menu.

## Why this spec exists

`UserBook.hiddenFromProfile` and `UserBook.annotationVisibility` exist since M4.1, and `VisibilityResolver` already reads the second one. No endpoint or screen writes either of them.

## Scope

**In:**

- `PATCH /v1/library/{id}` accepts `hiddenFromProfile` and `annotationVisibility`.
- `GET /v1/library/{id}` returns both fields.
- S8 "⋯" menu: "Hide from my profile" / "Show on my profile", and a radio group "Annotation visibility" (Public, Private, Inherit).
- S8 header: a lock icon with "Hidden from your profile" for a hidden book.
- S7 grid card quick menu: "Hide from profile" / "Show on profile".
- Copy in English and Spanish.
- Unit, integration, component and Playwright tests.
- Doc updates: `ARCHITECTURE.md` §7, `docs/DESIGN.md` S7 and S8, `ROADMAP.md` tick.

**Out of scope (for future specs):**

- Enforcing "hidden" against other viewers. No endpoint shows another user's content yet (`ProfileAccessPolicy`, M8.1).
- Settings → Privacy with the list of hidden books (M8.5).
- Annotation visibility in the library quick menu.
- A quick menu in the list view (it has none).
- Review visibility (M6.4).
- A migration. Both columns exist.

## Data model

No database change.

`packages/shared/src/library.ts`:

- `updateLibraryBodySchema` gains `hiddenFromProfile: z.boolean().optional()` and `annotationVisibility: inheritableVisibilitySchema.optional()`. The "Nothing to change" refinement counts them.
- `libraryDetailSchema` gains `hiddenFromProfile: z.boolean()` and `annotationVisibility: inheritableVisibilitySchema`.

The `PATCH` response (`libraryStatusSchema`) does not change.

## Behavior

### API

- Both fields are accepted in every status.
- The write happens under the existing `UserBook` row lock, with any other field of the same body, in one transaction.
- 404 `NOT_FOUND` for a missing, foreign or archived book. 400 `VALIDATION_ERROR` for another value.
- Writes count against the `writes` bucket.
- Changing `annotationVisibility` writes no annotation or note. Items with their own value keep it. Items with `INHERIT` resolve to the new value.

### S8 menu

Order: lifecycle actions of the status, separator, hide or show item, separator, "Annotation visibility" radio group, separator, "Remove from library".

- The radio items are "Public", "Private" and "Inherit (Private)" or "Inherit (Public)". The value in parentheses is the user's `defaultAnnotationVisibility`. While `me` is loading or failed, the label is "Inherit".
- Picking the current value writes nothing.
- No success toast. The header mark and the checked radio item show the result.
- While the request runs the menu button is disabled. Focus returns to it afterwards.
- On success the book detail, library and annotations queries refresh, so the Annotations tab shows the new lock values.
- On failure the values stay and a toast says what failed. `RATE_LIMITED` shows `common.rateLimited`. `NOT_FOUND` refreshes the views and shows the "book is gone" message.

### S7 quick menu

The hide or show item sits after "Manage tags" and before "Remove from library", in the same group. The card's lock mark appears or leaves after the request. Errors behave as in S8.

## Implementation plan

1. Shared schemas and API: accept both fields in `PATCH`, return both in the detail. Unit and integration tests (including 401, foreign and archived book, annotation `effective` after the change). Update web test fixtures.
2. S8: menu items, header mark, mutation, cache refresh, i18n. Component tests.
3. S7: quick menu item, mutation reuse, i18n. Component tests.
4. Docs: `ARCHITECTURE.md` §7, `docs/DESIGN.md` S7 and S8.
5. e2e: `apps/e2e/tests/book-privacy.spec.ts`, plus an axe scan of the open menu and the hidden header in `a11y.spec.ts` and a case in a mobile spec.

## Acceptance criteria

- [x] Hiding a book from S8 shows "Hidden from your profile" in the header, and the lock mark in the library grid and list, also after a reload.
- [x] "Show on my profile" removes both marks.
- [x] Hiding and showing work from the grid card quick menu.
- [x] Choosing "Public" for the book changes the lock of an inheriting highlight to public, with the tooltip "inherited from this book".
- [x] A highlight with its own visibility keeps it when the book value changes.
- [x] Choosing "Inherit" returns inheriting items to the account default.
- [x] The Inherit item names the account default.
- [x] A failed request keeps the old value and shows an error.
- [x] Another user gets 404 and an anonymous request gets 401 on `PATCH`.
- [x] The menu and mark show Spanish copy for a Spanish user.
- [x] `apps/e2e/tests/book-privacy.spec.ts`, `a11y.spec.ts` and the mobile case pass.

### UI states: S8 menu and header

- [x] **Normal:** menu items reflect the saved values; header mark only when hidden.
- [x] **Loading:** N/A, the values come with the book detail, which has its own skeleton.
- [x] **Empty:** N/A, a book always has both values.
- [x] **Error:** toast, old values stay.
- [x] **Light theme:** legible, tokens only.
- [x] **Dark theme:** legible, tokens only.
- [x] **Mobile:** menu fits at phone width and scrolls when taller than the screen.
- [x] **Desktop:** menu opens aligned to the "⋯" button.

### UI states: S7 quick menu item

- [x] **Normal:** label matches the book's value.
- [x] **Loading:** card menu button disabled while the request runs.
- [x] **Empty:** N/A, a card is a book.
- [x] **Error:** toast, mark unchanged.
- [x] **Light theme:** legible.
- [x] **Dark theme:** legible.
- [x] **Mobile:** item reachable in the scrolling menu.
- [x] **Desktop:** item reachable from hover and keyboard focus.

## Decisions

- **Yes:** inline radio group in the "⋯" menu. One level, works on touch. (User decision.)
- **No:** submenu or dialog for visibility.
- **Yes:** Inherit names the account default. (User decision.)
- **Yes:** header lock with text, menu label toggles. (User decision.)
- **No:** toast with Undo. The menu item undoes it.
- **Yes:** quick menu has hide only, as ROADMAP says. (User decision.)
- **Yes:** extend the existing `PATCH`. SPEC 28 and ARCHITECTURE §7 already place these fields there.
- **Yes:** hidden does not change the lock values. `VisibilityResolver` ignores it; `ProfileAccessPolicy` handles it in M8.1 (SPEC 31).

## What is **not** in this spec

- Public profiles or any view by another user.
- The hidden books list in Settings.
- Reviews.
