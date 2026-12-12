# SPEC 43 — Followers and following lists, remove follower and follow requests (M8.4)

> **Status:** Implemented
> **Depends on:** SPEC 40, SPEC 41, SPEC 42
> **Date:** 2026-12-11
> **Objective:** Let a reader open the followers and following lists of a profile in a modal, remove a follower, accept or decline pending follow requests, and have a profile that turns public accept every pending request.

## Why this spec exists

SPEC 42 left the follower and following counts as plain text and no code answers a follow request. Without M8.4 a private profile can receive requests that nobody can approve. The "switch to public accepts pending requests" rule has a domain method (`FollowPolicy.acceptsPendingRequests`, SPEC 40) but no caller. The Settings → Privacy screen that exposes the switch is M8.5; the switch itself already works through `PATCH /v1/me/settings`, so the rule ships here and is tested through that route.

## Scope

**In:**

- `GET /v1/users/{username}/followers` and `/following`, cursor-paged, behind the profile access rule.
- `GET /v1/me/follow-requests`, `POST /v1/me/follow-requests/{id}/accept` and `/decline`.
- `DELETE /v1/me/followers/{userId}`.
- Accept all pending requests when `profileVisibility` changes from `PRIVATE` to `PUBLIC` (event and listener).
- Events `follow.accepted` and `follow.removed`, emitted after commit. Nothing listens yet.
- Web: the counts in the profile header become buttons that open a Followers or Following modal. The modal state lives in the URL.
- Own Followers list: a "Requests" block with Accept and Decline, and "Remove" per follower.
- Shared Zod schemas, unit and integration tests, `apps/e2e/tests/followers.spec.ts`, EN and ES copy.
- Docs: `ARCHITECTURE.md`, `docs/DESIGN.md` (S11), `ROADMAP.md` tick.

**Out of scope (for future specs):**

- Notifications for a new follower, a new request or an accepted request (M9 listens to the events).
- Settings → Privacy screen and its profile visibility control (M8.5).
- User search and "follow back" suggestions (M8.5).
- Blocking, muting and bulk accept or decline.
- A follow button inside each row of the lists.
- Anonymous viewing of the lists (M8.7).

## Data model

This feature introduces no new tables. It reads and deletes `Follow` and `FollowRequest` rows (SPEC 40) and creates `Follow` rows when a request is accepted.

Shared contract (`packages/shared/src/follows.ts`):

```ts
// One row of a list. `id` is the user id.
type FollowListItem = { id: string; username: string; name: string; image: string | null };

// GET /v1/users/{username}/followers | /following?cursor=&limit=
type FollowListResponse = { items: FollowListItem[]; nextCursor: string | null };

// GET /v1/me/follow-requests, newest first, not paged
type FollowRequestItem = FollowListItem & { requestId: string; createdAt: string };
type FollowRequestsResponse = { items: FollowRequestItem[] };
```

Responses of the writes: accept and decline answer 204 no body; remove follower answers 204.

Events, emitted after the write commits (`apps/api/src/common/events/follow-events.ts`):

- `follow.accepted` `{ followerId, followingId }`: a request became a `Follow`, one event per request, also on bulk accept.
- `follow.removed` `{ followerId, followingId }`: the owner removed a follower.
- `profile.visibility-changed` `{ userId, from, to }`: emitted by `UsersService.updateSettings` only when the value changed. The `social` listener applies `FollowPolicy.acceptsPendingRequests` and calls the accept-all.

## Behavior

### Lists

- Both routes need a session. Access is `ProfileAccessPolicy.canViewProfileContent`: the owner, anyone on a public profile, approved followers on a private one. Otherwise 403 `FORBIDDEN`. Unknown username or onboarding account is 404 `NOT_FOUND`. No session is 401.
- Newest first by `Follow.createdAt`, then user id. `?limit=` is 1–60, default 24. The cursor holds the last position and is opaque; a malformed cursor is 400 `INVALID_CURSOR`, as in SPEC 41. It lives in `domain/follow-list-cursor.ts` (user ids are not UUIDs, so `profile-cursor` is not reused).
- Users still onboarding are not listed.
- The count in the profile header (SPEC 41) is the count of the same rows.

### Follow requests (owner only)

- `GET /v1/me/follow-requests` lists the caller's pending requests, newest first. Not paged.
- `POST .../{id}/accept` creates the `Follow` and deletes the request in one transaction, then emits `follow.accepted`. `POST .../{id}/decline` deletes the request and emits nothing.
- A request that does not exist, or whose `targetId` is not the caller, is 404 `NOT_FOUND`. Accept and decline are not repeatable: a second call is 404.
- If the `Follow` row already exists (the requester followed meanwhile), accept deletes the request and creates nothing.
- Accept, decline and remove follower all count against the `writes` rate limit bucket. No session is 401.
- `follow.accepted` is emitted for every request that is accepted, also when the `Follow` already existed (the request still became a follow from the owner's point of view). Decline emits nothing.
- The requests list leaves out requesters who have not finished onboarding. Accept and decline work on any pending request of the caller.

### Remove follower (owner only)

- `DELETE /v1/me/followers/{userId}` deletes the `Follow` where `followingId` is the caller and `followerId` is `userId`, then emits `follow.removed` only if a row was deleted. With no such follower it is the same 204 and nothing is emitted. The route is owner-only by construction: it always acts on the caller's own followers, so another user's id can only remove a follow of the caller's, never of someone else. Removing yourself is 400 `CANNOT_FOLLOW_SELF`. It does not block: the same user can follow or request again.
- Counts: the removed user's `Following` count and the caller's `Followers` count drop by one.

### Switch to public

- `UsersService.updateSettings` reads the previous `profileVisibility`. After the write commits, if the value changed, it emits `profile.visibility-changed` with `from` and `to`. The `social` listener asks `FollowPolicy.acceptsPendingRequests(from, to)`, so `users` knows nothing of requests.
- The `social` listener accepts every pending request of that user in one transaction: create a `Follow` for each (skip existing), delete all the requests, then emit one `follow.accepted` per request that was pending, also for a requester who already followed. The listener is idempotent.
- Switching to `PRIVATE` removes no `Follow` and no request.
- A profile that is already `PUBLIC` and still holds a pending request (listener failed) keeps it. The requests block still shows it and the owner can accept it.

### Screen

- On `/u/{username}` the "N followers" and "N following" in the header are buttons. A click opens the modal and sets `?list=followers` or `?list=following`. Closing removes the param. Back, forward and reload keep the modal state. An unknown `list` value is ignored.
- A viewer without content access (private profile) sees the counts as plain text, as in SPEC 42.
- **Modal.** Title "Followers" or "Following", close button, a list of rows: avatar, name, @username, each a link to `/u/{username}` that closes the modal. "Load more" below. Full screen on a phone, a dialog on desktop. Focus is trapped, Esc closes, focus returns to the button. It reuses the shared `Dialog` of `components/ui` (no new dependency), and the Remove confirmation is inline in the row, not a second dialog. Buttons keep the 44 px touch target on a phone.
- **Own Followers list.** At the top a "Requests" block, shown only when there are pending requests: each row has "Accept" and "Decline". Below, the followers, each with "Remove" and a confirmation "Remove {name}? They can follow you again." with "Remove" and "Cancel". Accept moves the row into the followers list and bumps the counts. Decline removes the row. Remove removes the row. A failure shows a toast and keeps the row. A 404 (the request was answered elsewhere) is a failure like any other: the toast shows and the lists refetch, which drops the stale row. Buttons show a pending state while the call runs.
- **Own Following list and others' lists:** rows only, no actions.
- **Loading:** row skeletons. **Empty:** "No followers yet" or "Not following anyone yet". **Error:** message and Retry, for the list and for the requests block separately.
- The header counts update from the writes (invalidate the profile header query).

## Implementation plan

1. Shared: list, request and item schemas, `FollowListQuery`, tests.
2. Domain: `follow-list-cursor.ts` with unit tests.
3. API reads: the two lists in `ProfilesRepository`, `ProfilesService` and `ProfilesController` (they share the access check of SPEC 41), the requests list in `FollowRepository` and `FollowService`, integration tests (public, private with and without access, own, paging, malformed cursor, unknown, unauthorized).
4. API writes: accept, decline, remove follower, events `follow.accepted` and `follow.removed`, integration tests (owner, other user's request 404, repeat 404, existing follow emits once, remove no-op emits nothing, a remove by another user leaves the follow alone, self, unauthorized).
5. Switch to public: event `profile.visibility-changed`, emitted by `UsersService.updateSettings`, listener in `social`, integration tests (accepts all, events, idempotent, public→private keeps follows, unchanged value emits nothing).
6. Web foundation: i18n keys EN and ES, API hooks, clickable counts, `?list=` URL state, modal shell with the list and paging.
7. Web owner actions: requests block, Accept, Decline, Remove with confirmation, header invalidation.
8. Docs: `ARCHITECTURE.md` (§7 module notes, §8 routes), `docs/DESIGN.md` S11, `ROADMAP.md`.
9. e2e: `apps/e2e/tests/followers.spec.ts`, helpers in `support/follows.ts`, axe cases in `a11y.spec.ts` and a mobile case.

## Acceptance criteria

- [x] `GET followers` and `GET following` return rows newest first with `nextCursor`, and the next page continues without repeats.
- [x] A viewer who cannot see a private profile gets 403 on both lists; an approved follower and the owner get 200.
- [x] Both lists answer 404 for an unknown username and 401 without a session.
- [x] A malformed cursor is 400.
- [x] `GET /v1/me/follow-requests` lists only the caller's pending requests.
- [x] Accept also emits `follow.accepted` when the `Follow` already existed, and bulk accept does the same.
- [x] Accept, decline and remove follower are rate limited in the `writes` bucket.
- [x] Accept creates the `Follow`, deletes the request and emits `follow.accepted` once; the requester's relationship is `FOLLOWING`.
- [x] Decline deletes the request and the requester's relationship is `NONE`.
- [x] Accept and decline answer 404 for a missing request, a repeat call and another user's request, and change nothing.
- [x] `DELETE /v1/me/followers/{userId}` removes the follower, emits `follow.removed`, answers 204 also when there is no such follower, and 400 for the caller's own id.
- [x] A removed follower can request or follow again.
- [x] `PATCH /v1/me/settings` from `PRIVATE` to `PUBLIC` turns every pending request into a `Follow` and emits one `follow.accepted` each.
- [x] The same patch with an unchanged value, or `PUBLIC` to `PRIVATE`, accepts nothing and removes nothing.
- [x] Clicking the followers or following count opens the modal and sets `?list=`; reload and back keep it.
- [x] The own Followers list shows the "Requests" block only when there are requests, and "Accept", "Decline" and "Remove" work and update the counts.
- [x] Another reader's list and the own Following list show no action buttons.
- [x] The counts of a viewer without access are not buttons.
- [x] Remove asks for confirmation and "Cancel" changes nothing.
- [x] No user-facing string is hardcoded; every new key exists in EN and ES.
- [x] `apps/e2e/tests/followers.spec.ts` passes: open and close with URL state, paging, private profile without and with access, accept, decline, remove, remove then follow again, switch to public accepts pending (through the settings route), empty and error states, Spanish copy.
- [x] `a11y.spec.ts` has the modal in light and dark, and a mobile case checks no horizontal scroll.
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm test:e2e` pass.

### UI states: Followers and Following modal

- [x] **Normal:** rows with avatar, name and username; own Followers shows requests and Remove.
- [x] **Loading:** row skeletons, no layout jump.
- [x] **Empty:** "No followers yet" or "Not following anyone yet".
- [x] **Error:** message and Retry for the list and for the requests block.
- [x] **Light theme:** all states legible and on tokens.
- [x] **Dark theme:** all states legible and on tokens.
- [x] **Mobile:** full screen, no horizontal scroll.
- [x] **Desktop:** a dialog with focus trap and Esc to close.

### UI states: Profile header counts

- [x] **Normal:** two buttons "N followers" and "N following".
- [x] **Loading:** covered by the header skeleton of SPEC 42.
- [x] **Empty:** counts of 0 are still buttons and open an empty list.
- [x] **Error:** covered by the header error of SPEC 42.
- [x] **Light theme / Dark theme:** legible, visible focus ring, on tokens.
- [x] **Mobile / Desktop:** no horizontal scroll; the touch target is at least 44 px.

## Decisions

- **Yes:** list access equals profile content access. One rule, no leak of names that the header hides.
- **Yes:** the switch to public goes through an event and a listener in `social`. `users` must not import `social` (CLAUDE.md cross-module rule).
- **Yes:** emit `follow.accepted` for every accepted request, also in bulk. M9 sends one "your request was accepted" per requester without new code in `social`.
- **Yes:** requests are not paged. A private profile has few; the list is capped by what the owner can read in one screen. Revisit if it grows.
- **Yes:** the modal state is `?list=` in the URL, like the tab state of SPEC 42.
- **Yes:** list rows expose the user `id`. The owner needs it for remove and the id is not secret (it already appears in other routes).
- **Yes:** a confirmation before Remove, none before Accept or Decline. Remove surprises the other user; the other two are the owner's direct answer.
- **No:** a follow button in each row. Needs the per-row relationship; M8.5 search needs it too and can add it once.
- **No:** blocking. DESIGN states "no blocking".
- **No:** accept in the notification list. Needs M9.

## Risks

| Risk | Mitigation |
| --- | --- |
| The listener fails after the visibility write commits, leaving pending requests on a public profile | The listener is idempotent and logged. The requests block still shows them and Accept works (an integration test covers it). |
| Accept and the requester's own follow race | `Follow` has a composite PK. Accept skips an existing row and still deletes the request. |
| A large follower list | Cursor paging with `limit` up to 60 and the `Follow(followingId)` index. |

## What is **not** in this spec

- Notifications and push for any follow event.
- Settings → Privacy and the visibility control.
- User search.
- Blocking, bulk actions, follow buttons inside rows.
- Anonymous or server-rendered lists.

Each one, if it lands, goes in its own spec.
