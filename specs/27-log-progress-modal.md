# SPEC 27 — Log progress modal and finish dialog (M5.3)

> **Status:** Implemented
> **Depends on:** SPEC 21, SPEC 22, SPEC 25, SPEC 26
> **Date:** 2026-12-09
> **Objective:** Let a reader log a reading session from the Library card menu in a modal (S9) that remembers the pages/percent toggle per book, and finish the book from a "Did you finish it?" dialog when progress reaches 100%.

## Why this spec exists

SPEC 26 built the sessions API but nothing in the UI calls it. DESIGN S9 says the modal opens "from Home and Book detail only", and those screens arrive in M5.5 and M5.4. To make M5.3 usable and testable now, the modal gets a temporary entry point: the Library card menu and list row. This spec amends DESIGN S9 for that. M5.4 and M5.5 add the entry points DESIGN lists, and the Library entry stays.

## Scope

**In:**

- `PATCH /v1/library/{id}` accepts an optional `progressStyle` (`PAGES` or `PERCENT`). It writes `UserBook.progressStyle`.
- `LibraryProgress` (shared schema, library list item) gets a `style` field: the effective preference (`UserBook.progressStyle`, else `User.progressStyle`), whether or not the book has pages. The modal needs it to start on the right toggle.
- `LogProgressModal` (S9): pages/percent toggle, number field, date field, live helper ("+32 pages since your last session"), updated progress bar, Save.
- Toggle rules: starts on `progress.style`; switching it calls `PATCH` with `progressStyle` right away; a book whose saved edition has no page count is always percentage and the toggle is hidden.
- `FinishDialog`: "Did you finish it?" when the save answer has `suggestFinish`. Yes calls `POST /v1/library/{id}/finish` (SPEC 21), plays the brass shimmer, shows a toast. Not yet closes the dialog and leaves the book in `READING`.
- Entry point: "Log progress" item in the Library card quick menu and in the list row, for `READING` books only.
- Toast "Session saved". Query cache refresh so the Library card bar and counts update.
- i18n keys in `packages/i18n` (EN and ES), no hardcoded strings.
- Tests: unit and component (Vitest), integration for the `PATCH` change, Playwright e2e and a11y scan.
- Update DESIGN S9 (entry point, no highlight/bookmark buttons yet), ARCHITECTURE §8 for `progressStyle` on `PATCH`, tick M5.3 in `ROADMAP.md`.

**Out of scope (for future specs):**

- Entry points on Home (M5.5) and Book detail (M5.4).
- "Add highlight" and "Add bookmark" buttons of S9 (M6.2).
- Rating and review prompt after finishing (M5.4 rating input, M6.4 review). The dialog ends with the shimmer and the toast.
- Sessions list, edit and delete UI (M5.4).
- Streak display (M5.5). The modal does not show the streak.
- Changing the user's default `progressStyle` (already in Settings).

## Data model

No new table and no migration. `UserBook.progressStyle` already exists (SPEC 19).

Shared schema changes in `packages/shared/src/library.ts`:

```ts
// PATCH /v1/library/{id}: at least one of status, editionRef, progressStyle
updateLibraryBodySchema = { status?, editionRef?, progressStyle?: 'PAGES' | 'PERCENT' }

// LibraryProgress gains the effective preference
LibraryProgress = { percentBp, unit, currentPage, pageCount, style: 'PAGES' | 'PERCENT' }
```

`unit` keeps its meaning (what the card shows, falls back to `PERCENT` without pages). `style` is the preference only.

### Behavior

- `PATCH` with only `progressStyle` returns 200 with the same shape as today and does not touch status or readings. It works on a book in any status, because the preference belongs to the book. It does not change `User.progressStyle`.
- Setting `progressStyle` to the value it already has leaves it unchanged and returns 200.
- The modal's number field means a page in `PAGES` and a whole percent 0-100 in `PERCENT`. The request sends `page` or `percentBp` (percent times 100). Exactly one is sent.
- The date defaults to today in the user's time zone, can go back, never forward (`max` = today). The API stays the authority (`READING_DATE_IN_FUTURE`).
- Helper text: with a previous position and `PAGES`, "+N pages since your last session" (N from the last session or reading position, never below 0). With `PERCENT` the helper reads "+N points since your last session" (N in whole percent points, never below 0). Without progress it says nothing. The helper is computed in the client from the reading's `currentPage` and `percentBp`; the server `pagesRead` is the source of truth after saving.
- Save with a value below the current position is allowed (the ledger handles it, SPEC 26). The helper shows 0.
- Field validation in the modal uses a shared Zod schema built on `logSessionBody`: integer, page 0 to page count, percent 0 to 100.
- After a save, the modal closes. If `suggestFinish` is true, the finish dialog opens in its place.

### UI states: Log progress modal

- **Normal:** toggle (hidden without page count), number field with unit label, date field, live helper, progress bar preview, Save and Cancel.
- **Loading:** Save shows a pending state and is disabled. The modal does not show a skeleton, because it has no data fetch of its own.
- **Empty:** a book with no progress shows an empty number field and no helper.
- **Error:** a failed save keeps the modal open with a problem message and Retry through Save. A `NO_OPEN_READING` answer (book changed elsewhere) says the book is no longer being read and refreshes the card. Field errors sit under the field.
- **Light and dark:** tokens only. Brass shimmer uses brass tokens.
- **Mobile and desktop:** modal is a bottom sheet width on mobile and a centered dialog on desktop. No horizontal scroll.
- **Reduced motion:** the shimmer is replaced by a static brass state.
- **Accessibility:** focus moves into the modal and returns to the menu trigger on close; toggle is a labeled radio group; `Escape` closes; errors are announced.

## Implementation plan

1. Shared and API: `progressStyle` in `updateLibraryBodySchema`, `style` in `LibraryProgress`, `LibraryService.write` saves the preference, `libraryProgress` returns `style`. Unit tests for `libraryProgress` and the schema. Integration tests for `PATCH` (happy path, no-op, any status, 401, another user's book 404, archived 404, empty body 400, bad value 400).
2. i18n: EN and ES keys for the modal, finish dialog, toasts and menu item. Message parity test passes.
3. Web data layer in `apps/web/src/features/progress/`: `use-log-session.ts`, `use-set-progress-style.ts`, `use-finish-reading.ts` with cache refresh through `lib/query-keys.ts` and `library-cache.ts`. Unit tests.
4. `LogProgressModal` with react-hook-form and the shared schema, toggle, helper and bar. Component tests for toggle start, remembered choice, hidden toggle without pages, helper text, validation, error state.
5. `FinishDialog` with brass shimmer and reduced-motion fallback. Component tests (Yes, Not yet, error).
6. Entry point: "Log progress" in `CardMenu` and the list row for `READING` books. Component tests.
7. `e2e`: `apps/e2e/tests/log-progress.spec.ts`, helpers in `support/library-api.ts` if needed, axe scan of the modal and the finish dialog in `tests/a11y.spec.ts` (light and dark), a mobile case in `responsive.mobile.spec.ts`. Update DESIGN S9, ARCHITECTURE §8, tick M5.3 in `ROADMAP.md`. Postgres must be running (`docker compose up -d`).

## Acceptance criteria

- [x] `PATCH /v1/library/{id}` with `{ progressStyle: 'PERCENT' }` returns 200, writes `UserBook.progressStyle` and leaves `User.progressStyle`, status and readings unchanged.
- [x] `PATCH` with the current value leaves it unchanged; with an empty body or a bad value returns 400 `VALIDATION_ERROR`; without a session 401; for another user's or an archived book 404.
- [x] A library list item for a `READING` book has `progress.style` equal to the book's saved style, else the user's.
- [x] A user with `progressStyle` PAGES sees the modal on pages for a book never logged; after switching to percent and saving, reopening the modal on that book starts on percent, and another book still starts on pages.
- [x] Changing the default in Settings does not change a book that has a saved style.
- [x] A book whose edition has no page count opens the modal in percentage with no toggle.
- [x] Saving page 150 on a 300-page book calls `POST .../sessions` with `page` 150; saving 25 in percent sends `percentBp` 2500.
- [x] The helper reads "+32 pages since your last session" after a previous position of 150 and an input of 182, and shows 0 for a lower input.
- [x] A date after today cannot be chosen; a past date is sent as `localDate`.
- [x] After saving, the toast "Session saved" shows, the modal closes and the Library card progress bar shows the new value without a reload.
- [x] Saving the last page or 100% opens "Did you finish it?"; Yes finishes the book (status Read, today), shows the shimmer and the toast, and the card leaves the Reading tab; Not yet closes the dialog and the book stays in Reading.
- [x] "Log progress" appears in the card menu and the list row for `READING` books only.
- [x] A save that fails keeps the modal open with the error message; the next Save can succeed.
- [x] Spanish copy shows with locale `es`; EN and ES message keys match.
- [x] Keyboard only: open the menu, open the modal, switch toggle, save, answer the finish dialog. Focus returns to the menu trigger after the modal closes.
- [x] `apps/e2e/tests/log-progress.spec.ts` passes (log in pages and percent, remembered toggle per book, helper, finish and Not yet, no-pages book, past date, Spanish, another user cannot reach the book, error state through a failing route); axe scan clean in light and dark; mobile case passes.
- [x] `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` pass.

## Decisions

- **Yes:** temporary entry point in the Library card menu and list row. Home and Book detail do not exist yet, and a modal with no way to open it cannot be tested through the UI. It stays after M5.4 and M5.5. (User decision.)
- **No:** a dev-only page or no entry point. It adds throwaway code and no real e2e.
- **Yes:** extend `PATCH /v1/library/{id}` with `progressStyle`. It follows ARCHITECTURE ("set when the user switches the toggle") and keeps session writes separate from preferences. (User decision.)
- **No:** send `progressStyle` with the session `POST`. It mixes concerns and saves only after a log.
- **Yes:** save the toggle at the moment it is switched, not at Save. DESIGN says the choice is saved when the user switches.
- **Yes:** add `progress.style` to `LibraryProgress`. `unit` falls back to `PERCENT` without pages, so it cannot tell the modal the real preference.
- **Yes:** finish dialog ends with shimmer and toast only. Rating and review prompts wait for M5.4 and M6.4. (User decision.)
- **No:** "Add highlight" and "Add bookmark" buttons. Annotations are M6. DESIGN S9 is amended to say so until M6.2.
- **Yes:** the server never finishes by itself (SPEC 26). The dialog calls `finish`, which sets `finishedOn` to today.
- **Yes:** the percent input is a whole number 0-100, stored as basis points times 100. Decimals are not offered in F1.

## Risks

| Risk | Mitigation |
| --- | --- |
| Book changes status in another tab, then Save | The API answers 409 `NO_OPEN_READING`; the modal shows it and refreshes the card. |
| Toggle write fails while the modal is open | The toggle reverts and shows the error; the saved value is the last one the server accepted. |
| Helper disagrees with the server `pagesRead` | The helper is a preview; the card shows server values after the refresh. |
| Shimmer hurts reduced-motion users | The global reduced-motion rule in `base.css` ends the animation at once, leaving a plain brass bar. |

## What is **not** in this spec

- Home and Book detail entry points.
- Highlight and bookmark buttons in the modal.
- Rating and review prompt after finishing.
- Sessions list and editing UI.
- Streak display.
- Any new table or migration.
