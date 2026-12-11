# SPEC 42 — Profile page, four favorites and follow button (M8.3)

> **Status:** Implemented
> **Depends on:** SPEC 40, SPEC 41
> **Date:** 2026-12-11
> **Objective:** Show a reader's profile at `/u/{username}` with four favorites, three tabs and a working follow button, for the owner and for other signed-in readers.

## Why this spec exists

M8.3 is the first screen on top of the profile reads of SPEC 41, but the roadmap line also needs two write paths that no earlier task built: the four favorites (`ProfileFavorite`, `PUT /v1/me/favorites`) and the follow, unfollow and cancel routes. They ship here because the screen is dead without them. Followers lists, requests and accept or decline stay in M8.4.

## Scope

**In:**

- Web route `/u/{username}` for signed-in readers, own profile and others'.
- Header: avatar, name, @username, bio, followers and following counts as plain text, "{n} books read this year", follow button.
- Four favorites above the tabs. The owner picks them in a dialog.
- Tabs Library (status sub-tabs), Reviews and Highlights, read from the SPEC 41 routes.
- Private profile view for a viewer without access: header, lock, "This account is private", follow request button, no tabs.
- Table `ProfileFavorite` (one migration) and `PUT /v1/me/favorites`.
- `favorites` field on the profile header response.
- `POST` and `DELETE /v1/users/{username}/follow`, with the events `follow.created` and `follow.requested`.
- The avatar menu "Profile" item links to `/u/{username}`.
- Shared Zod schemas, unit and integration tests, `apps/e2e/tests/profile-page.spec.ts`, EN and ES copy.
- Docs: `ARCHITECTURE.md`, `docs/DESIGN.md` (S11 "Built in SPEC 42"), `ROADMAP.md` tick.

**Out of scope (for future specs):**

- "Edit profile" button and Settings → Profile (no task builds them yet; the button is left out).
- Followers and following modal, remove follower, pending requests, accept and decline, and the clickable counts (M8.4).
- Notifications and the code that listens to the follow events (M9).
- User search and Settings → Privacy (M8.5).
- Server-rendered public page, anonymous viewing in the browser and the Open Graph image (M8.7).
- Reviews on the work page (M8.6).
- Pinning a favorite that is not in the owner's library.

## Data model

New table, one migration `profile_favorite`:

| Column | Type | Notes |
| --- | --- | --- |
| `userId` | text | FK `User`, cascade on delete |
| `position` | int | 1–4, CHECK; PK (`userId`, `position`) |
| `workId` | text | FK `Work`, cascade on delete; unique (`userId`, `workId`) |

Shared contract (`packages/shared/src/profiles.ts` and `follows.ts`):

```ts
// ProfileHeader gains one field. Empty when canViewContent is false.
type ProfileHeader = { /* SPEC 41 fields */ favorites: ProfileBook[] }; // ordered by position, 0–4

// PUT /v1/me/favorites
type FavoritesBody = { workRefs: string[] }; // 0–4 distinct local work ids; the order is the position
type FavoritesResponse = { favorites: ProfileBook[] };

// POST and DELETE /v1/users/{username}/follow
type FollowResponse = { relationship: ProfileRelationship };
```

Events, emitted after the write commits: `follow.created` `{ followerId, followingId }` and `follow.requested` `{ requesterId, targetId }`. Nothing listens yet.

## Behavior

### Favorites

- `PUT /v1/me/favorites` replaces the whole list in one transaction, serialized per user by an advisory lock. An empty list clears it.
- Every `workRef` must be a work of a non-archived book of the caller that is not hidden from the profile. Otherwise 422 `FAVORITE_NOT_IN_LIBRARY` and nothing changes.
- A repeated `workRef`, a catalog ref or more than four is 400 `VALIDATION_ERROR`. No session is 401. The call counts against `writes`.
- The header lists a favorite only while its book is still in the owner's library, not archived and not hidden. The row stays; the favorite comes back if the book does.
- The header leaves `favorites` empty when `canViewContent` is false.

### Follow

- `POST` follows a public profile (`Follow`) or requests a private one (`FollowRequest`), decided by `FollowPolicy`. Response 200 `{ relationship }` is `FOLLOWING` or `REQUESTED`. A repeated call writes nothing and returns the current state.
- `DELETE` removes the `Follow` or the pending `FollowRequest` and returns `{ relationship: 'NONE' }`. With neither, it is the same 200.
- Following yourself is 400 `CANNOT_FOLLOW_SELF`, for both verbs. Unknown username or an account still onboarding is 404 `NOT_FOUND`. No session is 401. Both verbs count against `writes`.
- Two parallel `POST`s end in one row: a unique violation is read as the repeated call.
- `follow.created` fires only when a `Follow` row was created, `follow.requested` only when a `FollowRequest` row was created.
- The write lives in a new `FollowService` and `FollowRepository` in `social`, with the routes in `ProfilesModule`. `ProfilesRepository` stays read-only.

### Screen `/u/{username}`

- The page needs a session (the app layout). A signed-out visitor goes to sign in, as for every app route. Public viewing without an account is M8.7.
- The tab and sub-tab live in the URL: `?tab=library|reviews|highlights` (default `library`) and `&status=`.
- **Header.** Serif name, `@username`, bio, "N followers · N following" as text, "{n} books read this year". The bio is left out when empty.
- **Follow button** (not on the own profile). Public profile: "Follow". Private profile: "Request to follow". `REQUESTED`: "Requested", a click cancels at once. `FOLLOWING`: "Following", a menu with "Unfollow". The button shows a pending state while the call runs, the header takes the new relationship and counts from the response, and a failure shows a toast and keeps the old state.
- **Favorites.** Four covers in a row above the tabs, each a link to its work page. For another reader the row shows only the filled covers and is left out with none. The owner always sees four slots; an empty slot is a button "Choose favorites", and a "Choose favorites" button opens the dialog also when slots are filled ("Change favorites").
- **Fill from a tag.** The dialog has a "Fill from a tag" select with the user's tags (left out with none). A tag with up to four pinnable books (hidden books skipped) replaces the selection with them. A tag with more filters the list below to that tag, with "Showing books tagged {name}. Pick up to 4." and "Show all books", and the user picks which; the selection is kept. Nothing is saved until "Save favorites". A tag with no pinnable book shows "No books with this tag can be pinned." No new endpoint: it reads `GET /v1/library?tags=`.
- **Favorites dialog.** Lists the owner's library (title order, "Load more"), without hidden books. Selecting adds the book at the next position, up to four; a selected strip on top shows the order and removes with a button. "Save favorites" calls the PUT and toasts "Favorites updated". Full screen on a phone. Loading: row skeletons. Empty library: "Add books to your library to pick favorites" with a link to search. Error: message and Retry. A failed save keeps the selection and shows an inline error.
- **Library tab.** Sub-tabs All, Reading, Want to read, Read, Abandoned with the counts of SPEC 41, a cover grid with a rating when present and "×N" for rereads, "Load more". Empty: "No books yet".
- **Reviews tab.** Cover, title, rating in the viewer's own scale, date, body collapsed when long; a spoiler review shows "This review contains spoilers · Show". Empty: "No reviews yet". "Load more".
- **Highlights tab.** Cover, title, page or percent, the text, and its public notes. Empty: "No highlights yet". "Load more".
- **Private, no access.** Header, a lock icon with "This account is private", the follow request button, no favorites, no tabs. The bio is not shown (SPEC 41).
- **Not found.** "We could not find this profile" with a link to Home.
- **Error.** Message and Retry, for the header and for each tab.
- The own profile looks the same as another reader's tabs: no private items. A line under the tabs says nothing extra.

## Implementation plan

1. Shared: `ProfileHeader.favorites`, `FavoritesBody`, `FavoritesResponse`, `FollowResponse` and the new error codes, with tests.
2. Migration `profile_favorite`, `PUT /v1/me/favorites` in the `library` module, and integration tests (success, replace, clear, foreign work, archived, hidden, duplicate, unauthorized).
3. Header `favorites` in `ProfilesRepository` and `ProfilesService`, with integration tests (order, private profile, hidden and archived book).
4. `FollowService`, `FollowRepository`, controller routes and events, with integration tests (public, private, repeat, cancel, unfollow, self, unknown, unauthorized, race).
5. Web foundation: i18n keys EN and ES, API hooks, route `/u/[username]`, avatar menu link, header, follow button, private and not found views.
6. Web tabs: Library, Reviews, Highlights with paging and the URL state.
7. Web favorites: row and dialog.
8. Docs: `ARCHITECTURE.md` (§5 table, §8 routes, §7 favorites read), `docs/DESIGN.md`, `ROADMAP.md`.
9. e2e: `apps/e2e/tests/profile-page.spec.ts`, helpers in `support/`, axe cases in `a11y.spec.ts` and a mobile case.

## Acceptance criteria

- [x] `PUT /v1/me/favorites` stores up to four works in order and replaces the previous list.
- [x] It answers 422 `FAVORITE_NOT_IN_LIBRARY` for a work not in the caller's library, in an archived book or in a hidden book, and changes nothing.
- [x] It answers 400 for a repeated work or five works, and 401 without a session.
- [x] The header returns favorites in position order, and none to a viewer without content access.
- [x] A favorite whose book is archived or hidden is not returned.
- [x] `POST follow` on a public profile creates a `Follow` and returns `FOLLOWING`; on a private one it creates a `FollowRequest` and returns `REQUESTED`.
- [x] A repeated `POST` changes nothing and emits no second event.
- [x] `DELETE follow` removes a follow or a request and returns `NONE`; with neither it returns the same 200.
- [x] Following yourself is 400 `CANNOT_FOLLOW_SELF`; an unknown username is 404; no session is 401.
- [x] `follow.created` and `follow.requested` fire once, after the commit, and only on a created row.
- [x] `/u/{username}` shows the header, the favorites and the three tabs of a public profile.
- [x] The tab, the sub-tab and the status are kept in the URL and restored on reload.
- [x] A reader following a public profile sees "Following" and "Unfollow" removes it; the follower count changes with it.
- [x] A reader requesting a private profile sees "Requested"; a click cancels it and the button returns to "Request to follow".
- [x] A private profile without access shows the lock, "This account is private", the button and no tabs.
- [x] The own profile has no follow button and no "Edit profile".
- [x] The dialog fills the selection from a tag with up to four pinnable books, lists the tag's books to choose from when it has more, and saves only on "Save favorites".
- [x] The owner chooses, reorders by pick order, saves and clears favorites; another reader sees them.
- [x] The followers and following counts are not links or buttons.
- [x] The avatar menu "Profile" opens the own profile.
- [x] An unknown username shows "We could not find this profile".
- [x] No user-facing string is hardcoded; every new key exists in EN and ES.
- [x] `apps/e2e/tests/profile-page.spec.ts` passes: public profile, tabs and URL state, follow and unfollow, request and cancel, private view, favorites choose and clear, another reader sees favorites, not found, Spanish copy.
- [x] `a11y.spec.ts` has the profile page in light and dark, and a mobile case checks no horizontal scroll.
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm test:e2e` pass.

### UI states: Profile page

- [x] **Normal:** header, favorites and a tab with real data.
- [x] **Loading:** header skeleton, then row or grid skeleton per tab; no layout jump.
- [x] **Empty:** "No books yet", "No reviews yet", "No highlights yet"; owner favorites slots.
- [x] **Error:** message and Retry for the header and for each tab.
- [x] **Light theme:** all states legible and on tokens.
- [x] **Dark theme:** all states legible and on tokens.
- [x] **Mobile:** no horizontal scroll; the favorites row fits four covers; the dialog is full screen.
- [x] **Desktop:** all states work.

### UI states: Favorites dialog

- [x] **Normal:** library list, selected strip, Save.
- [x] **Loading:** row skeletons.
- [x] **Empty:** empty library message with a link to search.
- [x] **Error:** message and Retry; a failed save shows an inline error and keeps the selection.
- [x] **Light theme / Dark theme:** legible and on tokens.
- [x] **Mobile / Desktop:** full screen on a phone; a dialog on desktop.

## Decisions

- **Yes:** route `/u/{username}`. Short, no clash with app routes, ready for M8.7.
- **Yes:** the favorites live in the `library` module, as ARCHITECTURE §7 lists, and the profile header reads them through `ProfilesRepository`, inside its recorded read exception.
- **Yes:** favorites come from the owner's non-archived, non-hidden library. A favorite can never expose a hidden book.
- **Yes:** a "Fill from a tag" select in the dialog (added after review, on request). It only fills the selection, so favorites stay an explicit choice. **No:** syncing favorites automatically with a tag named "favoritos": it hides a rule behind a user-chosen name and needs its own spec.
- **No:** pinning any catalog work. Needs a search inside the dialog and breaks the "only what the owner has" rule.
- **Yes:** the PUT replaces the whole list. Four items, one call, no ordering endpoints.
- **Yes:** a favorite row stays when its book leaves the library, and the header filters it. Restoring the book restores the favorite.
- **Yes:** follow and unfollow are `POST` and `DELETE` on one path, as ARCHITECTURE §8 lists, and both return the new relationship so the screen needs no refetch.
- **Yes:** events are emitted now, with no listener. M9 subscribes without touching the follow code again.
- **Yes:** counts are plain text. M8.4 turns them into buttons with the modal.
- **No:** an "Edit profile" button. Settings → Profile has no task; a dead button is worse than none. DESIGN S11 is updated in the docs step.
- **Yes:** a signed-out visitor goes to sign in. Anonymous viewing needs server rendering and arrives in M8.7.
- **Yes:** "Request to follow" for a private profile, "Follow" for a public one, so the reader knows before the click.

## Risks

| Risk | Mitigation |
| --- | --- |
| Two parallel follow calls | Primary key and unique pair; a unique violation counts as a repeat. Integration test. |
| The favorites dialog filters hidden books on the client after paging | Use the field the library list already returns; the PUT checks on the server. |
| `approveFollower` e2e helper writes the database directly | Kept, because accepting a request is M8.4. Public follows in the new tests use the route. |

## What is **not** in this spec

- Edit profile, Settings → Profile or Privacy.
- Followers and following lists, remove follower, requests, accept, decline.
- Notifications or any listener of the follow events.
- User search, server rendering, Open Graph image, anonymous viewing in the browser.
- Reviews on the work page.
- Favorites outside the owner's library.
