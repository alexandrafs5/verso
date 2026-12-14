# SPEC 48 — Notifications: table, social events, dropdown, page and unread count (M9.2)

> **Status:** Implemented
> **Depends on:** SPEC 40, SPEC 42, SPEC 43, SPEC 47
> **Date:** 2026-12-11
> **Objective:** Store in-app notifications for follow requests, new followers and accepted requests, and show them in a bell dropdown with an unread count and on a full `/notifications` page.

## Why this spec exists

SPEC 42 and SPEC 43 emit `follow.created`, `follow.requested` and `follow.accepted` and nothing listens. A private profile can receive requests that the owner only finds by opening their own Followers list. M9.2 is the first listener. It also fills the bell placeholder that SPEC 5 left in the top bar.

ROADMAP M9.2 says "events from social and imports". No imports module exists (M11) and manual-book approval is M10.3. Those two notification types get their enum value, their rendering and their tests here, and their writers in M10.3 and M11.3, which ROADMAP already assigns to them.

## Scope

**In:**

- Prisma model `Notification` and enum `NotificationType`, one forward-only migration.
- `modules/notifications`: service, repository, listener, controller.
- Listener for `follow.requested`, `follow.created` and `follow.accepted`, plus two new events, `follow.request-declined` and `follow.request-cancelled`.
- `requestId` added to the `follow.requested` payload.
- Endpoints: list, unread count, mark one read, mark all read.
- Web: bell with unread badge and polling, dropdown (latest 10), `/notifications` page, rendering of all five types.
- Inline Accept and Decline on a follow request row, through the existing SPEC 43 routes.
- Shared Zod schemas, unit and integration tests, web tests, `apps/e2e/tests/notifications.spec.ts`, EN and ES copy.
- Docs: `ARCHITECTURE.md`, `docs/DESIGN.md` (S12), `ROADMAP.md` tick, `CLAUDE.md` read-exception list.

**Out of scope (for future specs):**

- Writers for `IMPORT_FINISHED` (M11.3) and `MANUAL_BOOK_APPROVED` (M10.3).
- Web Push, `PushSubscription`, `push.send` job and the daily reminder (F1.5, P5).
- Cleanup of old notifications (M9.3).
- Per-type notification settings and mute.
- Likes, comments, club notifications [F3]/[F4].
- Deleting a single notification from the UI.
- Realtime delivery. The count is polled.

## Data model

```prisma
enum NotificationType {
  FOLLOW_REQUEST
  NEW_FOLLOWER
  FOLLOW_ACCEPTED
  IMPORT_FINISHED
  MANUAL_BOOK_APPROVED
}

model Notification {
  id        String           @id
  userId    String // recipient
  type      NotificationType
  actorId   String? // who caused it; null for system types
  data      Json             @default("{}")
  readAt    DateTime?        @db.Timestamptz(3)
  createdAt DateTime         @default(now()) @db.Timestamptz(3)
  user      User             @relation("NotificationRecipient", fields: [userId], references: [id], onDelete: Cascade)
  actor     User?            @relation("NotificationActor", fields: [actorId], references: [id], onDelete: Cascade)

  @@index([userId, createdAt(sort: Desc), id(sort: Desc)])
  @@index([userId, readAt])
}
```

Deleting the recipient or the actor deletes the row. `id` is generated the way `FollowRequest.id` is. `data` by type:

| Type | `actorId` | `data` |
| --- | --- | --- |
| `FOLLOW_REQUEST` | the requester | `{ requestId }` |
| `NEW_FOLLOWER` | the follower | `{}` |
| `FOLLOW_ACCEPTED` | the user who accepted | `{}` |
| `IMPORT_FINISHED` | null | `{ importId }` (M11.3) |
| `MANUAL_BOOK_APPROVED` | null | `{ workId, title }` (M10.3) |

Shared contract (`packages/shared/src/notifications.ts`):

```ts
type NotificationActor = { id: string; username: string; name: string; image: string | null };
type NotificationItem = {
  id: string;
  type: NotificationType;
  actor: NotificationActor | null;
  data: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
};
// GET /v1/notifications?cursor=&limit=
type NotificationListResponse = { items: NotificationItem[]; nextCursor: string | null };
// GET /v1/notifications/unread-count
type UnreadCountResponse = { count: number };
```

Events (`apps/api/src/common/events/follow-events.ts`):

- `follow.requested` payload becomes `{ requesterId, targetId, requestId }`.
- New `follow.request-declined` `{ requesterId, targetId }`, emitted by decline after commit.
- New `follow.request-cancelled` `{ requesterId, targetId }`, emitted when the requester cancels (`DELETE /v1/users/{username}/follow` with a pending request), only when a row went.

## Behavior

### Writing notifications

The `NotificationsListener` in `notifications` reacts to events. A listener error is logged and never fails the write (SPEC 42).

- `follow.requested` creates `FOLLOW_REQUEST` for `targetId`, actor `requesterId`, `data.requestId`.
- `follow.created` creates `NEW_FOLLOWER` for `followingId`, actor `followerId`.
- `follow.accepted` deletes the `FOLLOW_REQUEST` of `followingId` from `followerId`, then creates `FOLLOW_ACCEPTED` for `followerId`, actor `followingId`. This also covers the bulk accept when a profile turns public.
- `follow.request-declined` and `follow.request-cancelled` delete the `FOLLOW_REQUEST` of `targetId` from `requesterId`. Nothing is created.
- No notification is created for yourself.
- A new `NEW_FOLLOWER` or `FOLLOW_ACCEPTED` is skipped when an unread one with the same recipient, type and actor exists. Follow, unfollow and follow again does not stack rows. A new `FOLLOW_REQUEST` replaces any old one of the same pair instead, so its `requestId` is always the live one.
- This spec supersedes SPEC 42 (`follow.requested` also carries `requestId`; cancelling emits `follow.request-cancelled`) and SPEC 43 (decline emits `follow.request-declined`).
- Unfollow and remove follower delete nothing.

### Endpoints

All need a session (401 otherwise). Every query is scoped to the caller.

- `GET /v1/notifications?cursor=&limit=`: newest first by `createdAt`, then `id`. `limit` 1–50, default 20. The cursor is opaque (`domain/notification-cursor.ts`); a malformed cursor is 400 `INVALID_CURSOR`. Read and unread rows are listed together.
- `GET /v1/notifications/unread-count`: `{ count }`, rows with `readAt` null.
- `POST /v1/notifications/{id}/read`: sets `readAt` when null. 204, also when already read. A missing id or another user's id is 404 `NOT_FOUND`.
- `POST /v1/notifications/read-all`: sets `readAt` on every unread row of the caller. 204, also when none.
- The two `POST` routes count against the `writes` rate limit bucket.

### Read exception

`NotificationsRepository` reads the actor's `User` row (`id`, `username`, `name`, `image`) through the Prisma relation, because the list needs it in one query. It never writes it. This is the fifth recorded read-only exception (ARCHITECTURE.md §7 and CLAUDE.md).

### Web

- **Bell** (top bar, all widths). Unread badge in wine (`bg-accent`, `text-on-accent`: brass has no readable text color in both themes): the number up to 99, then "99+", hidden at 0. Accessible name "Notifications" plus the count when above 0. The count query refetches every 60 seconds while the tab is visible, on window focus and after any notification mutation.
- **Dropdown** (from 768px up). Click on the bell opens the latest 10 (`limit=10`), unread rows marked with a brass dot. Header "Notifications" and "Mark all as read" (disabled at 0 unread). Footer link "See all" to `/notifications`. Uses a new `Popover` in `components/ui` (same `radix-ui` package), because a menu cannot hold the Accept and Decline buttons of a request row. Below 768px the bell links to `/notifications`.
- **Page** `/notifications` under `(app)`. Back link per the shell rule. 20 rows, "Load more". Same row component as the dropdown, plus "Mark all as read".
- **Row.** Avatar of the actor, a sentence, a relative time, a brass dot when unread. Clicking the row marks it read and opens its target. Opening the dropdown or the page marks nothing.

| Type | Sentence | Target |
| --- | --- | --- |
| `FOLLOW_REQUEST` | "{name} requested to follow you" | `/u/{username}` |
| `NEW_FOLLOWER` | "{name} started following you" | `/u/{username}` |
| `FOLLOW_ACCEPTED` | "{name} accepted your follow request" | `/u/{username}` |
| `IMPORT_FINISHED` | "Your Goodreads import finished" | `/settings/data` (S15 does not exist yet) |
| `MANUAL_BOOK_APPROVED` | "Your book “{title}” was approved" | `/works/{workId}` |

- **Follow request actions.** A `FOLLOW_REQUEST` row has "Accept" and "Decline" buttons (SPEC 43 routes with `data.requestId`). On success the row leaves the list, the count drops, and the profile counts and requests queries are invalidated. A 404 means someone already answered: the list refetches, the row goes and the toast "We could not answer that request. Try again." shows. Buttons show a pending state. The row text still links to the profile.
- **Loading:** row skeletons. **Empty:** "You're all caught up". **Error:** message and Retry, for the list and for the count apart; a failed count hides the badge and never blocks the bell.
- The mapper from item to sentence and target is a pure function (`features/notifications/describe-notification.ts`) with a unit test for all five types.

## Implementation plan

1. Shared: enum, schemas, query schema, tests.
2. Prisma: model, enum, relations on `User`, migration. Update `.env.example` only if needed (none expected).
3. Events: add `requestId` to `follow.requested`, add `follow.request-declined` and `follow.request-cancelled`, emit them from `social`; adjust the existing social integration tests.
4. Domain: `notification-cursor.ts` and the skip-duplicate rule as a small pure function, with unit tests.
5. API: `notifications` module (repository, service, listener, controller), wired into `app.module.ts`; integration tests (each event, duplicate skip, accept clears the request notification, decline and cancel clear it, list paging, malformed cursor, count, read one, read all, another user's id 404, unauthorized, rate limit, listener failure does not fail the write).
6. Web foundation: i18n keys EN and ES, API hooks with the 60 s poll, `describe-notification.ts` with tests.
7. Web UI: bell badge, dropdown, row component, `/notifications` page, inline Accept and Decline, component tests.
8. Docs: `ARCHITECTURE.md` (§3 table, §7 notes and fifth exception, §8 routes, events), `docs/DESIGN.md` S12 "Built in SPEC 48", `CLAUDE.md` exception list, `ROADMAP.md` tick.
9. e2e: `apps/e2e/tests/notifications.spec.ts`, helpers in `support/notifications.ts` (including a SQL insert of `IMPORT_FINISHED` and `MANUAL_BOOK_APPROVED` rows), axe cases in `a11y.spec.ts` (dropdown and page, light and dark), a mobile case.

## Acceptance criteria

- [x] `follow.requested` creates one `FOLLOW_REQUEST` for the target with the requester as actor and `data.requestId`.
- [x] A public follow creates one `NEW_FOLLOWER` for the followed user.
- [x] Accepting a request deletes the `FOLLOW_REQUEST` and creates `FOLLOW_ACCEPTED` for the requester; a bulk accept (profile turns public) does the same for each request.
- [x] Declining or cancelling a request deletes its `FOLLOW_REQUEST` and creates nothing.
- [x] Follow, unfollow, follow again leaves one unread `NEW_FOLLOWER`.
- [x] A listener failure does not fail the follow call.
- [x] `GET /v1/notifications` returns newest first with `nextCursor`, and the next page continues without repeats; a malformed cursor is 400.
- [x] The list returns only the caller's rows and includes the actor's name, username and image.
- [x] `GET /v1/notifications/unread-count` counts only the caller's unread rows.
- [x] `POST /{id}/read` answers 204, also when already read; a missing or another user's id is 404 and changes nothing.
- [x] `POST /read-all` marks only the caller's rows.
- [x] All routes answer 401 without a session; the two `POST` routes are in the `writes` bucket.
- [x] The bell shows the unread count, "99+" above 99, and nothing at 0.
- [x] The count refreshes on focus, after a mutation and by the 60 s poll while visible.
- [x] The dropdown lists the latest 10; "See all" opens `/notifications`; below 768px the bell opens `/notifications`.
- [x] Opening the dropdown or the page marks nothing as read; clicking a row marks it read and opens its target.
- [x] "Mark all as read" clears the badge and the dots.
- [x] Accept and Decline on a request row work, remove the row and drop the count; a 404 refreshes the list.
- [x] All five types render the sentence and target of the table; the two system types are covered by `describe-notification` tests and by e2e rows inserted in SQL.
- [x] Empty state says "You're all caught up".
- [x] No user-facing string is hardcoded; every new key exists in EN and ES.
- [x] `apps/e2e/tests/notifications.spec.ts` passes: request with Accept, request with Decline, new follower, accepted request, badge count ("99+" is covered by a component test), mark one, mark all, load more, empty state, error state, anonymous redirect, another user sees nothing, Spanish copy.
- [x] `a11y.spec.ts` covers the dropdown and the page in light and dark; a mobile case checks no horizontal scroll.
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm test:e2e` pass.

### UI states: Bell and dropdown

- [x] **Normal:** badge, latest 10 rows, header action and "See all".
- [x] **Loading:** row skeletons, no layout jump.
- [x] **Empty:** "You're all caught up".
- [x] **Error:** message and Retry; a failed count only hides the badge.
- [x] **Light theme:** legible and on tokens.
- [x] **Dark theme:** legible and on tokens.
- [x] **Mobile and tablet:** N/A for the dropdown below 768px; the bell links to the page. The dropdown opens from 768px, tablet included.
- [x] **Desktop:** opens, closes on Esc and outside click, keyboard reachable, focus returns to the bell.

### UI states: Notifications page

- [x] **Normal:** rows, "Mark all as read", "Load more".
- [x] **Loading:** row skeletons.
- [x] **Empty:** "You're all caught up".
- [x] **Error:** message and Retry.
- [x] **Light theme:** legible and on tokens.
- [x] **Dark theme:** legible and on tokens.
- [x] **Mobile and tablet:** no horizontal scroll; Accept and Decline keep a 44 px touch target (`notifications.mobile.spec.ts`).
- [x] **Desktop:** centered column, same row component.

## Decisions

- **Yes:** the enum carries all five types now. M10.3 and M11.3 then add only a writer, with no migration. ROADMAP already gives them those tasks.
- **No:** writer stubs for imports and manual books. Nothing could call them.
- **Yes:** delete the `FOLLOW_REQUEST` notification when the request is answered or cancelled. No Accept button can point at a dead request. The requester still gets `FOLLOW_ACCEPTED` on accept.
- **No:** keep it as read-only history. It would need a resolved flag in `data` and a second row state.
- **Yes:** two new events, `follow.request-declined` and `follow.request-cancelled`, so `social` never calls `notifications`.
- **Yes:** `requestId` in the `follow.requested` payload, so the row can call the SPEC 43 routes without another lookup.
- **Yes:** skip a duplicate unread `NEW_FOLLOWER` or `FOLLOW_ACCEPTED` of the same actor. `FOLLOW_REQUEST` replaces instead, because its `data` holds a request id that must stay live.
- **Yes:** poll the count every 60 s while visible, plus on focus. No WebSockets (CLAUDE.md). The Render Free API wakes on a visible tab only.
- **No:** polling in a hidden tab. It would keep the API awake for nothing.
- **Yes:** a click marks read, opening marks nothing, so unread dots survive a look at the dropdown.
- **Yes:** `IMPORT_FINISHED` links to `/settings/data` until S15 exists.
- **Yes:** a `Popover`, not a `DropdownMenu`, for the panel. Menu items cannot contain buttons, and Accept and Decline are buttons. No new dependency.
- **Yes:** a wine badge. Brass stays for the unread dots, which carry no text.
- **Yes:** a fifth read-only exception for the actor join, recorded in the docs. The alternative, a copy of name and image in `data`, goes stale on rename.
- **No:** push in this spec. It belongs to P5 and F1.5.

## Risks

| Risk | Mitigation |
| --- | --- |
| A listener failure leaves a request without a notification | Events are emitted after commit and the event bus logs the error. The owner still sees the request in the Followers list (SPEC 43). |
| Polling wakes the Render Free API | Poll only while the tab is visible. The count route is a single indexed query. |
| A stale `FOLLOW_REQUEST` after a missed event | Accept and Decline answer 404 and the list refetches, which drops the row. M9.3 cleans rows older than 90 days. |
| The follow and notification writes are not atomic | Accepted for in-app notifications. Duplicate skip makes a retry safe. |

## What is **not** in this spec

- Writers for `IMPORT_FINISHED` and `MANUAL_BOOK_APPROVED`.
- Web Push and the daily reminder.
- Cleanup job (M9.3).
- Notification settings, mute, delete one.
- Likes, comments and club notifications.
- Realtime delivery.

Each one of those, if it lands, goes in its own spec.
