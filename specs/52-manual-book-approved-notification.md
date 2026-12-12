# SPEC 52 — MANUAL_BOOK_APPROVED notification (M10.3)

> **Status:** Implemented
> **Depends on:** SPEC 48 (notifications), SPEC 50 (manual books), SPEC 51 (admin queue)
> **Date:** 2026-12-12
> **Objective:** When an admin approves a manual book, the user who created it gets one in-app `MANUAL_BOOK_APPROVED` notification that links to the now public work page.

## Why this spec exists

SPEC 48 built the notification type, the API and the UI row for `MANUAL_BOOK_APPROVED`, and SPEC 51 built approve, but neither writes the row. This spec adds the only missing piece, the writer, with the same event pattern as the follow notifications: `admin` never calls `notifications`.

## Scope

**In:**

- A new event `manual-book.approved` in `apps/api/src/common/events/manual-book-events.ts`, payload `{ workId, title, creatorId }`, with an `emitManualBookApproved` helper like `emitFollowCreated`.
- `AdminManualBooksService.approve` emits it after the approve update has committed. The title is the work title at approval time.
- A pure draft builder `manualBookApprovedDraft` in `apps/api/src/modules/notifications/domain/notification-drafts.ts`: recipient is the creator, `actorId` is `null`, `data` is `{ workId, title }`. It returns `null` when `creatorId` is `null`.
- `NotificationsListener.onManualBookApproved` turns the event into a row through `NotificationsService.notify`.
- Docs: ARCHITECTURE (§5 Notification row note, §7 events paragraph), DESIGN S-notifications "Built in" paragraph, ROADMAP tick, SPEC status.
- Tests: unit, integration (real Postgres), e2e.

**Out of scope (for future specs):**

- Notification for reject or merge. Only approve notifies.
- Push, email or any channel other than the in-app row.
- A reject reason or any admin note in the notification.
- Notifying the other users who hold the book. Only the creator is told.
- `IMPORT_FINISHED` writer (M11.3).
- Any web change. The row already renders and links to `/works/{workId}` (SPEC 48).

## Data model

No Prisma model, no migration, no shared schema change. `MANUAL_BOOK_APPROVED` already exists in the `NotificationType` enum and in `packages/shared/src/notifications.ts`.

```ts
// apps/api/src/common/events/manual-book-events.ts
export const MANUAL_BOOK_APPROVED = 'manual-book.approved';
export type ManualBookApproved = { workId: string; title: string; creatorId: string | null };
```

The row written: `userId = creatorId`, `type = MANUAL_BOOK_APPROVED`, `actorId = null`, `data = { workId, title }`, `readAt = null`.

## Implementation plan

1. **Event and domain.** `manual-book-events.ts` and `manualBookApprovedDraft` in `notification-drafts.ts`. Unit tests: draft fields, `null` creator gives `null`.
2. **Listener.** `onManualBookApproved` in `NotificationsListener`. Covered by the integration test in step 3.
3. **Emit on approve.** Inject `EventEmitter2` in `AdminManualBooksService`; read `title` and `createdById` in the existing pre-approve read; after a won `decide`, call `emitManualBookApproved`. Integration tests in `admin.integration.test.ts` (see criteria).
4. **Docs.** ARCHITECTURE, DESIGN, ROADMAP tick, spec status.
5. **e2e.** Cases in `apps/e2e/tests/admin-manual-books.spec.ts`; helper in `support/notifications.ts` if one is needed. Run only the new and affected files.

Each step leaves the system green and is committed on its own.

## Acceptance criteria

API:

- [ ] Approving a pending manual book creates exactly one `MANUAL_BOOK_APPROVED` notification for its creator, with `actor` null and `data = { workId, title }`, unread.
- [ ] `GET /v1/notifications` and `GET /v1/notifications/unread-count` of the creator show it; no other user gets one.
- [ ] Rejecting or merging a book creates no notification.
- [ ] A second approve on the same book is 409 `REVIEW_NOT_PENDING` and creates no second notification.
- [ ] A book whose creator account is gone (`createdById` null) approves with 204 and creates no notification.
- [ ] A listener failure does not fail the approve: the book is still `PUBLIC` and `APPROVED`.
- [ ] If the approve update loses a race (409), no notification is written.
- [ ] An admin who approves their own book gets the notification like any creator.

Web:

- [ ] The creator sees the row "Your book “{title}” was approved" in the bell panel and on `/notifications`, with the unread dot; clicking it marks it read and opens `/works/{workId}`, which now loads for any user.

### UI states

N/A: no screen or component changes. The row and its states belong to SPEC 48 and are already covered there.

### Tests that must pass

- Unit: `apps/api/src/modules/notifications/domain/notification-drafts.test.ts`.
- Integration: `apps/api/src/modules/admin/admin.integration.test.ts` (new cases above).
- e2e: `apps/e2e/tests/admin-manual-books.spec.ts` and, if touched, `notifications.spec.ts`. Cases: creator creates a manual book, admin approves it in the UI, creator's bell shows 1 unread, the row opens the public work page; reject creates no notification; the admin sees no notification for it. No new a11y or mobile case: no layout is new. No new strings, so no Spanish case.

## Decisions

- **Yes:** an `EventEmitter2` event, listened to in `notifications`. Same pattern as the follow events, and `admin` imports nothing from `notifications`. **No:** `admin` calling `NotificationsService` directly; it adds a module dependency the architecture avoids.
- **Yes:** emit after the update has committed, with `emitAsync`; a listener error is logged and never fails the approve. **No:** writing the row inside the approve transaction; a notification is not worth failing an approval.
- **Yes:** `actorId = null`. SPEC 48 already defines the row as system generated, and the admin identity is not shown to the creator. **No:** the admin as actor; it would show an avatar and a profile link.
- **Yes:** notify the creator only. Other holders of the book are not told. **No:** notifying holders; M10.3 says "your manual book".
- **Yes:** notify an admin who approves their own book. The row is system generated and the book did become public. **No:** a self-skip; it is a special case with no benefit.
- **Yes:** no dedupe. A work can be approved once (409 after), so a duplicate cannot occur. **No:** reusing the unread-duplicate rule; it needs an actor.
- **Yes:** the title is a snapshot at approval. Later renames do not change the row, like every other `data` payload.
- **Yes:** e2e creates the notification through the real approve flow. The SQL insert helper for `MANUAL_BOOK_APPROVED` in `support/notifications.ts` stays for the existing SPEC 48 render test.

## Risks

| Risk | Mitigation |
| --- | --- |
| Approve succeeds but the row is lost (listener error) | Accepted: logged, and the book is public. Integration test pins that approve still succeeds |
| `createdById` is null after the creator is deleted | `manualBookApprovedDraft` returns `null`; `notify` writes nothing; tested |

## What is **not** in this spec

- Reject, merge, or holder notifications.
- Push or email delivery.
- Web changes of any kind.
- The `IMPORT_FINISHED` writer (M11.3).

Each one, if it lands, goes in its own spec.
