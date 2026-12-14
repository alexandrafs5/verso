# SPEC 45 — Public reviews on the work page (M8.6)

> **Status:** Implemented
> **Depends on:** SPEC 18, SPEC 34, SPEC 40, SPEC 41, SPEC 42
> **Date:** 2026-12-11
> **Objective:** Show the public reviews of a work, from public profiles only, newest first and spoiler-hidden, in a new Reviews section of the work page (S3).

## Why this spec exists

Reviews exist since SPEC 34 and show on profiles since SPEC 42, but a reader on S3 sees nobody else's opinion. `ProfileAccessPolicy.canShowOnWorkPage` (SPEC 40) and `Review.workId` ("denormalized for the work page") were built for this task. The work page also has to respect a rule the profile does not: a private profile hides its public reviews from the work page too (DESIGN, privacy section).

## Scope

**In:**

- `GET /v1/works/{ref}/reviews?cursor=&limit=`: public reviews of one work, newest first, cursor-paged, served by the `reviews` module.
- Access rule: a review shows only when `canShowOnWorkPage` is true (review `PUBLIC`, book not hidden, author profile `PUBLIC`). Archived books are left out, as on profiles.
- A work that is not saved in the catalog (an Open Library work nobody added) answers `200` with an empty page. Nothing is persisted and the provider is not called.
- Web, S3: a "Reviews" section under the info block with rows (avatar, name linked to the profile, rating in the viewer's scale, date, collapsed text), spoiler hiding with "Show", "Load more", loading, empty and error states.
- The viewer's own public review shows like any other.
- Refactor: the spoiler gate of `ReviewsPanel` (SPEC 42) moves to a shared `SpoilerGatedText`; the `ReviewsPanel` behavior and its tests do not change. The `text-accent` of that gate and of `CollapsibleText` becomes `text-accent-text`, because the dark theme failed contrast.
- Shared Zod schemas, unit and integration tests, EN and ES copy.
- e2e: `apps/e2e/tests/work-reviews.spec.ts` and a mobile case, axe scan of S3 with reviews in `a11y.spec.ts`.
- Docs: `ARCHITECTURE.md` (§7 module row, the new read exception, API table, "Not built yet"), `docs/DESIGN.md` (S3 "Added in M8.6" note becomes "Built in SPEC 45"), `CLAUDE.md` (fourth read exception), `ROADMAP.md` tick.

**Out of scope (for future specs):**

- Community averages, reader counts, rating histograms (DESIGN: none in F1).
- Reactions, comments, reporting or sorting options on reviews.
- Showing the viewer's own private review on the page (it is on S8).
- Anonymous viewing of the work page (M8.7 covers public profiles only).
- A review filter by language or by edition.
- Notifications about new reviews.

## Data model

This feature introduces no new tables or columns. It reads `Review`, `UserBook` and `User`. Prisma schema and migrations do not change. `Review.workId` is already indexed.

Shared contract (`packages/shared/src/reviews.ts`):

```ts
// GET /v1/works/{ref}/reviews?cursor=&limit=   limit 1..30, default 10
type WorkReview = {
  id: string;
  author: { username: string; name: string; image: string | null };
  rating: number | null; // 0..100, the author's rating of the book
  body: string;
  containsSpoilers: boolean; // a public review always answers; null is treated as true
  createdAt: string; // ISO
  updatedAt: string; // ISO
};
type WorkReviewsResponse = { items: WorkReview[]; nextCursor: string | null };
```

Conventions:

- Order: `createdAt` desc, then `id` desc. The cursor is opaque (the position of the last row), malformed gives 400 `INVALID_CURSOR`, as in the profile lists.
- Ratings are drawn in the viewer's own scale in the web (`LibraryRating`), never converted by the API.
- An author without a username is left out (defensive: accounts still onboarding cannot hold a public review).

## Implementation plan

1. Shared: add `workReviewSchema`, `workReviewsResponseSchema`, `workReviewsQuerySchema` and types to `packages/shared/src/reviews.ts`, with a schema test.
2. API repository: `ReviewsRepository.findPublicForWork(workId, { after, limit })`. Filter `workId`, `visibility: PUBLIC`, `userBook: { hiddenFromProfile: false, archivedAt: null }`, `user: { profileVisibility: PUBLIC, username: { not: null } }`. Select the author, the rating and the spoiler flag. Prisma only.
3. API service: `ReviewsService.listForWork(userId, ref, query)`. Resolve the ref through `CatalogService.findWorkForLibrary` (a work that is not saved gives an empty page, an invalid ref 400 and an unknown or unviewable one 404, as in `GET /v1/works/{ref}`). Page, map, and re-check each row with `ProfileAccessPolicy.canShowOnWorkPage` as the rule of record. `ReviewsModule` imports `CatalogModule` and `SocialModule`; check there is no import cycle.
4. API controller: `GET /v1/works/:ref/reviews` in the `reviews` module, session required, `ZodValidationPipe` on the query, problem+json errors. No rate limit bucket beyond the global one.
5. API tests: unit test for the row-to-DTO mapping (null spoilers become true); integration test (real Postgres) for the happy path, order and paging, each exclusion (private review, private profile, hidden book, archived book), own review shown, unsaved work gives an empty page, invalid ref, unknown local work, malformed cursor, unauthorized (401).
6. Web data: `useWorkReviews(workRef)` (TanStack Query, infinite) in `apps/web/src/features/works/`, query key in `lib/query-keys.ts`. Do not add the work page to profile caches.
7. Web UI: `WorkReviews` section in `apps/web/src/features/works/`, mounted in `WorkPage` under the info block. Reuse `CollapsibleText`, `LibraryRating`, `ProfileLoadMore`-style load more and the spoiler pattern of `ReviewsPanel`. Extract the spoiler block into a shared component instead of copying it. Add EN and ES copy to `packages/i18n`.
8. e2e: `work-reviews.spec.ts` and a mobile case; helpers in `support/` (publish a review for a user, set profile visibility); axe case for S3 with reviews. Run the new files only.
9. Docs: `ARCHITECTURE.md`, `docs/DESIGN.md`, `CLAUDE.md`, `ROADMAP.md` tick; set this spec to `Implemented`.

## Acceptance criteria

- [x] `GET /v1/works/{ref}/reviews` returns only reviews that are `PUBLIC`, of books neither hidden nor archived, by authors with a `PUBLIC` profile.
- [x] A private profile's public review is absent, even for an approved follower of that author.
- [x] Items are newest first; `limit` 10 by default, 1–30 accepted; a second page continues without repeats or gaps.
- [x] A review with `containsSpoilers` null answers `containsSpoilers: true`.
- [x] The viewer's own public review is in the list.
- [x] An Open Library work that is not saved answers `200 { items: [], nextCursor: null }` and creates no catalog row.
- [x] Invalid ref answers 400 `INVALID_REF`, unknown local work 404 `CATALOG_NOT_FOUND`, malformed cursor 400 `INVALID_CURSOR`, no session 401.
- [x] Making a profile private, hiding a book or archiving it removes the review from the next response.
- [x] The S3 Reviews section shows avatar (initial fallback), name linking to `/u/{username}`, rating in the viewer's scale, date and text collapsed when long.
- [x] A spoiler review shows "This review contains spoilers" and a "Show" button; pressing it reveals the text.
- [x] "Load more" appends the next page and shows a retry when that request fails.
- [x] Spanish copy shows for every string of the section.
- [x] `pnpm lint && pnpm typecheck && pnpm test` pass; `work-reviews.spec.ts`, its mobile case and the `a11y.spec.ts` S3 case pass.

### UI states: S3 Reviews section

- [x] **Normal:** renders rows with real data and all elements present.
- [x] **Loading:** shows row skeletons; no layout jump when data arrives.
- [x] **Empty:** heading "No reviews yet" with a short line; no action (the viewer writes a review from S8).
- [x] **Error:** message with a Retry button; the rest of S3 stays usable.
- [x] **Light theme:** all states above are legible and use theme tokens.
- [x] **Dark theme:** all states above are legible and use theme tokens.
- [x] **Mobile:** all states above work at phone width, no horizontal scroll.
- [x] **Desktop:** all states above work at desktop width.

## Decisions

- **Yes:** the route lives in the `reviews` module, which owns the review data. It imports `CatalogModule` (for the ref) and `SocialModule` (for the policy). Rejected: a route in `catalog` (couples catalog to reviews), and a social read repository (widens the exceptions list for no gain).
- **Yes:** `ReviewsRepository` reads `User` and `UserBook` for this route. This is a fourth recorded read exception (read only, every query scoped by the work), because the filter and the page must run in one database query.
- **Yes:** an unsaved work answers an empty page. Reviews exist only for library books, so an unsaved work has none, and the hard rule forbids persisting on view. Rejected: 404, which would break S3 for fresh Open Library works.
- **Yes:** 10 per page with "Load more", the pattern of the other lists. Rejected: 20 per page (longer page for little gain).
- **Yes:** the viewer's own public review shows like the others, with no pinning or label. Rejected: pinned "Your review" (not in DESIGN), hiding it (needs a DESIGN change).
- **Yes:** archived books are left out, as on profiles, so the same book never shows on one surface and not the other.
- **Yes:** the author's name links to their public profile. Not in DESIGN's row list, but it is the only way to reach the reader and costs no new state. Flag for the docs step.
- **No:** a policy check in the database only. The query repeats the rule, and the service re-checks it with `canShowOnWorkPage`, so the policy stays the rule of record.

## Risks

| Risk | Mitigation |
| --- | --- |
| Query rule drifts from `canShowOnWorkPage` | The service re-checks each row with the policy, and an integration test covers every exclusion. |
| An import cycle between `reviews`, `catalog` and `library` | Check at step 3; if a cycle appears, stop and ask. |
| A private profile leaks through the work page | Integration and e2e tests cover private profile plus approved follower. |
| Long page with many reviews | Paging at 10; text collapsed. |

## What is **not** in this spec

- Community averages, reader counts or histograms.
- Reactions, comments, reports or sort options.
- The viewer's own private review on S3.
- Anonymous work pages and the SSR public profile (M8.7).
- Any new table, column or migration.
