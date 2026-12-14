# SPEC 35 — Home "Recent highlights" section (M6.5)

> **Status:** Implemented
> **Depends on:** SPEC 29, SPEC 31, SPEC 32
> **Date:** 2026-12-10
> **Objective:** Show the reader's 3 latest highlights on Home, each linking to its book.

## Scope

**In:**

- A `highlights` key in the `GET /v1/home` payload.
- The "Recent highlights" section on S1, between "This month" and "Want to read".
- Home refresh after a highlight is created, edited or deleted.
- English and Spanish copy.
- Unit, integration, component and Playwright tests.
- Docs: `docs/DESIGN.md` S1, `ARCHITECTURE.md` §8 (`GET /v1/home` row), `ROADMAP.md` tick.

**Out of scope (for future specs):**

- A page that lists all highlights.
- Bookmarks and notes on Home.
- Favorite highlights and "quote of the year" (F2).
- Any new table, migration or endpoint.

## Data model

No new tables. The feature reads `Annotation`, `UserBook` and `Work`.

Addition to `packages/shared/src/home.ts`:

```ts
HOME_HIGHLIGHTS_MAX = 3

homeHighlightSchema = {
  id: uuid, userBookId: uuid, title: string,
  text: string,
  page: int | null, percentBp: int | null,
}

homeResponseSchema.highlights: homeHighlight[]   // at most 3
```

## Behavior

- **Which highlights.** Annotations of type `HIGHLIGHT` of the session user, newest `createdAt` first, ties by `id` descending, at most 3. Editing a highlight does not move it. Highlights of archived books are left out. Visibility and "hidden from profile" do not matter, because only the owner sees Home. The status of the book does not matter.
- **Modules.** `LibraryListRepository` returns the ids of the user's archived books and the titles of the books of the 3 highlights. `AnnotationsService.latestHighlights(userId, excludedUserBookIds, limit)` returns the highlights. `HomeService` joins both. The recorded read exception of `LibraryListRepository` does not widen.
- **Item.** The highlight text in display serif italic at 20px or more, with a 2px brass bar on the left. Line breaks are kept. The text is cut after 4 lines with an ellipsis. Under it, one link "{title} · p. {page}" to `/library/{userBookId}`, which opens the Annotations tab. A highlight without a page shows the percentage, as on the book page.
- **No "See all".** Each item links to its own book.
- **Section empty.** Heading plus "No highlights yet".
- **Empty library.** The new-user state of SPEC 29 is unchanged and shows no highlights section.
- **Loading.** The Home skeleton gains a placeholder for the section.
- **Error.** The existing Home error with Retry covers the whole payload.
- **Refresh.** Creating, editing and deleting a highlight invalidate the Home query.

## Implementation plan

1. Shared and API: schema with unit tests; `AnnotationsService.latestHighlights` and its repository query; the two library queries; `HomeService`; `LibraryModule` already imports `AnnotationsModule`. Integration tests in `home.integration.test.ts`.
2. i18n: EN and ES keys `home.highlights.*`.
3. Web: `RecentHighlights` component, skeleton, Home invalidation in `use-annotations.ts`, component and hook tests. Update existing Home fixtures.
4. Docs: DESIGN S1, ARCHITECTURE §8, ROADMAP tick.
5. `e2e`: new cases in `apps/e2e/tests/home.spec.ts`; Home with highlights in `tests/a11y.spec.ts` (light and dark) and `tests/responsive.mobile.spec.ts`; helpers in `support/library-api.ts`.

## Acceptance criteria

- [x] `GET /v1/home` returns `highlights` with the 3 newest highlights, newest first, and 401 without a session.
- [x] Bookmarks, notes and highlights of archived books never appear.
- [x] Another user's highlights never appear.
- [x] A restored book's highlights appear again.
- [x] Home shows each highlight with its text, book title and page (or percentage).
- [x] The title link opens the book on the Annotations tab.
- [x] A long highlight is cut after 4 lines and causes no horizontal scroll.
- [x] With books but no highlights, the section shows "No highlights yet".
- [x] A user with an empty library sees no highlights section.
- [x] A highlight added or deleted on the book page shows on Home without a reload.
- [x] Spanish copy shows with locale `es`; EN and ES message keys match.
- [x] `apps/e2e/tests/home.spec.ts`, `tests/a11y.spec.ts` and `tests/responsive.mobile.spec.ts` pass.
- [x] `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` pass.

### UI states: Recent highlights section

- [x] **Normal:** up to 3 highlights with title link.
- [x] **Loading:** skeleton in the Home skeleton, no layout jump.
- [x] **Empty:** "No highlights yet".
- [x] **Error:** covered by the Home error with Retry.
- [x] **Light theme:** legible, tokens only.
- [x] **Dark theme:** legible, tokens only.
- [x] **Mobile:** no horizontal scroll.
- [x] **Desktop:** text column no wider than 820px, as in `docs/design`.

## Decisions

- **Yes:** each "{title} · p. {page}" line links to its book. The 3 highlights can come from 3 books, so one "See all" has no clear target. DESIGN S1 wording changes. (User decision.)
- **Yes:** short empty message, like the other Home sections. (User decision.)
- **Yes:** clamp at 4 lines. The full text is one click away. (User decision.)
- **Yes:** order by creation time. An edit is not a new highlight.
- **Yes:** `highlights` travels in `GET /v1/home`, so a cold start stays one request.
- **No:** widening the `LibraryListRepository` exception to the `Annotation` table. The annotations service already owns that table.
