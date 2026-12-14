# SPEC 34 — Review table, endpoints and the S8 Review tab (M6.4)

> **Status:** Implemented
> **Depends on:** SPEC 24, SPEC 28, SPEC 32, SPEC 33
> **Date:** 2026-12-10
> **Objective:** Let a reader write, edit and delete one review per library book in a new S8 Review tab, with a required spoiler answer before it is public.

## Scope

**In:**

- `Review` table and migration.
- `GET`, `PUT` and `DELETE /v1/library/{id}/review`.
- Zod schemas in `packages/shared/src/reviews.ts`.
- `modules/reviews` (service, repository). `library` owns the routes, the ownership check and the row lock, as for annotations (SPEC 32).
- S8 Review tab, after Annotations, Sessions and Readings, reachable at `/library/{id}?tab=review`.
- A "Write a review" step in the finish dialog.
- English and Spanish copy.
- Unit, integration, component and Playwright tests.
- Docs: `ARCHITECTURE.md` §5.3 and §7, `docs/DESIGN.md` S3 and S8, `ROADMAP.md` tick.

**Out of scope (for future specs):**

- Public reviews on the work page and `GET /v1/works/{ref}/reviews` (M8.6).
- `ProfileAccessPolicy` and any read by another user (M8.1, M8.2).
- Reporting reviews, comments, feed events, export and import of reviews.
- Rich text.

## Data model

```prisma
enum Visibility { PUBLIC PRIVATE }   // reuse if the enum already exists

model Review {
  id               String     @id
  userBookId       String     @unique   // cascade on delete
  userId           String               // cascade on delete
  workId           String               // restrict, denormalized for M8.6
  body             String
  visibility       Visibility @default(PRIVATE)
  containsSpoilers Boolean?
  createdAt        DateTime   @default(now())
  updatedAt        DateTime   @updatedAt
}
```

- CHECK: `body` is not blank.
- CHECK: a `PUBLIC` review has a non-null `containsSpoilers`.
- Index on `workId`.

```ts
putReviewBody  { body, visibility, containsSpoilers: boolean | null }  // PUBLIC needs a boolean
review         { body, visibility, containsSpoilers, createdAt, updatedAt }
reviewResponse { review: review | null }
```

- `body` is trimmed, 1 to 20,000 characters. Line breaks are kept.

## API

| Method | Path | Success | Errors |
| --- | --- | --- | --- |
| GET | `/v1/library/{id}/review` | 200 `{ review }`, `null` without one | 404, 400 |
| PUT | `/v1/library/{id}/review` | 200 `{ review }`, creates or replaces | 404, 400 |
| DELETE | `/v1/library/{id}/review` | 204 | 404 |

- 401 without a session.
- 404 `NOT_FOUND` for a missing, foreign or archived book. `DELETE` without a review is also 404.
- 400 `VALIDATION_ERROR`, including a public review without a spoiler answer.
- Writes count against `writes` and lock the `UserBook` row. `GET` has no bucket.
- Every book status accepts a review.

## UI

### Review tab

- Empty: "No review yet" and "Write a review". The button opens the editor in the tab.
- Editor: labeled text area, "Public" / "Private" control (starts on Private), "Save", "Cancel".
- Picking Public shows "Does this review contain spoilers?" with "Yes" and "No". Nothing is preselected on a first publish. A stored answer is preselected when editing.
- Save with Public and no answer shows a field error and sends nothing.
- Saved view: text with line breaks, lock, "Contains spoilers" when true, last edit date, "Edit", "Delete".
- Lock: Public to Private saves at once. Private to Public opens the editor with Public picked, so the spoiler question is answered there.
- Delete asks first.
- A failed save keeps the typed text. A failed lock change keeps the old value and shows a toast.
- Loading: skeleton. Load error: message and "Retry".

### Finish dialog

- After the shimmer, an unrated book gets the rating step first. "Save rating" or "Skip" moves to the review step.
- A rated book goes to the review step after the shimmer.
- Review step: "Write a review" and "Not now". The dialog no longer closes on a timer.
- "Write a review" opens `/library/{id}?tab=review&write=1`. The tab opens the editor when there is no review, then drops `write`.
- This replaces the SPEC 28 behavior where "Skip" closed the dialog.
- A draft survives a tab switch.

## Implementation plan

1. Shared schemas and their tests.
2. Prisma model, migration with the CHECKs, schema integration test.
3. `reviews` module and the three routes, with integration tests (401, foreign 404, archived 404, spoiler rule, cascade on permanent delete).
4. Web: Review tab with the `?tab=` parameter, read view and empty, loading and error states, strings and tests.
5. Web: editor, lock and delete, with tests.
6. Web: review step in the finish dialog; update its tests.
7. Docs.
8. e2e: `apps/e2e/tests/reviews.spec.ts`, `reviews.mobile.spec.ts`, axe scan in `a11y.spec.ts` (light and dark), helpers in `support/library-api.ts`, fixes in specs that expect the old finish dialog. Tick M6.4.

## Acceptance criteria

- [x] Each route answers 401 without a session and 404 for another user's or an archived book, writing nothing.
- [x] A public review without a spoiler answer is rejected by the API and by the form.
- [x] A review survives a reload, can be edited and can be deleted.
- [x] A new review starts Private.
- [x] The lock makes a public review private at once, and asks the spoiler question to make it public.
- [x] A book in any status accepts a review.
- [x] Deleting the book permanently deletes the review.
- [x] The finish dialog's "Write a review" opens the Review tab editor.
- [x] Spanish copy shows for a Spanish user.
- [x] `apps/e2e/tests/reviews.spec.ts`, `reviews.mobile.spec.ts` and `a11y.spec.ts` pass.
- [x] `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` pass.

### UI states: Review tab

- [x] **Normal:** saved review with lock and actions.
- [x] **Loading:** skeleton, no layout jump.
- [x] **Empty:** message and "Write a review".
- [x] **Error:** "Retry" on load; typed text kept on a failed save.
- [x] **Light theme:** tokens only.
- [x] **Dark theme:** tokens only.
- [x] **Mobile:** no horizontal scroll.
- [x] **Desktop:** editor and view fit the tab column.

### UI states: finish dialog review step

- [x] **Normal:** two buttons, keyboard reachable.
- [x] **Loading:** N/A, no request.
- [x] **Empty:** N/A, a fixed step.
- [x] **Error:** N/A, no request.
- [x] **Light and dark:** tokens only.
- [x] **Mobile and desktop:** fits the dialog.

## Decisions

- **Yes:** work-page reviews stay in M8.6; the DESIGN S3 line is corrected. (User decision.)
- **Yes:** new reviews start Private. (User decision.)
- **Yes:** any book status. (User decision.)
- **Yes:** the finish dialog links to the tab. (User decision.)
- **No:** editor inside the finish dialog.
- **No:** `INHERIT` for reviews. ARCHITECTURE §5.3 has `PUBLIC` and `PRIVATE` only.
- **Yes:** the editor is inline in the tab, not a dialog.
- **Yes:** 20,000 characters, the note limit.
- **Yes:** a `GET` route, not a field in the book detail, as annotations and sessions do.

## What is **not** in this spec

- Any view of a review by another user.
- Home highlights, favorites, export, import.
