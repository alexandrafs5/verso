# SPEC 44 — User search and Settings → Privacy (M8.5)

> **Status:** Implemented
> **Depends on:** SPEC 33, SPEC 41, SPEC 42, SPEC 43
> **Date:** 2026-12-11
> **Objective:** Let a reader find other users from the top-bar quick results and a Users tab on the search page, and let them control profile visibility, the default annotation visibility and the list of hidden books in Settings → Privacy.

## Why this spec exists

Profiles, follows and requests exist (SPEC 41–43), but a reader can only reach a profile by typing its URL, and the privacy switch that M8.4 made meaningful (a switch to public accepts pending requests) has no screen. M8.5 adds both. The ROADMAP puts M8.5 in F1, while `docs/DESIGN.md` tags the Users parts of S2 and the quick results "[F2]". The human decided that the ROADMAP wins: this spec builds them, and its docs step removes the three stale "[F2]" tags.

## Scope

**In:**

- `GET /v1/search/users?q=&cursor=&limit=`: user search by prefix on username and display name, cursor-paged, with a total.
- `GET /v1/library/hidden?cursor=&limit=`: the caller's books hidden from the profile.
- Web, top bar: a "Users" group (max 5) under the Books group in the quick results, keyboard reachable.
- Web, S2: tabs "Books" and "Users" (`?tab=users`), the Users tab with its count, a list of rows and "Load more".
- Web, S13: a "Privacy" section at `/settings/privacy` with profile visibility, default annotation visibility and the hidden books list with "Show on profile" per book.
- Shared Zod schemas, unit and integration tests, EN and ES copy.
- e2e: `apps/e2e/tests/user-search.spec.ts` and `apps/e2e/tests/privacy-settings.spec.ts`, helpers, axe and mobile cases.
- Docs: `ARCHITECTURE.md`, `docs/DESIGN.md` (Search behavior, S2, S13), `ROADMAP.md` tick, and `CLAUDE.md` (`GET /v1/library/hidden` in the `LibraryListRepository` exception).

**Out of scope (for future specs):**

- A follow button in search rows (the button lives on the profile, DESIGN S2).
- Substring or fuzzy matching, ranking by mutual follows, "people you may know".
- Searching bios, favorites or books of a user.
- Recent searches for users (the recent list stays text only and is shared with books).
- Settings → Profile, Account and Preferences (later tasks).
- The per-book and per-item privacy controls (SPEC 33, 34 already built them).
- Anonymous user search (M8.7 covers anonymous profiles only).
- Notifications for accepted requests (M9).

## Data model

This feature introduces no new tables or columns. `ProfileVisibility`, `defaultAnnotationVisibility` (SPEC 7) and `UserBook.hiddenFromProfile` (SPEC 33) already exist. Prisma schema and migrations do not change.

Shared contract (`packages/shared/src/user-search.ts`, and `library.ts` for the hidden list):

```ts
// GET /v1/search/users?q=&cursor=&limit=   q: trimmed, leading "@" removed, 2..SEARCH_QUERY_MAX chars
type UserSearchItem = {
  id: string;
  username: string;
  name: string;
  image: string | null;
  profileVisibility: 'PUBLIC' | 'PRIVATE'; // drives the lock badge, nothing else about the profile
};
type UserSearchResponse = { items: UserSearchItem[]; nextCursor: string | null; total: number };

// GET /v1/library/hidden?cursor=&limit=   same paging query as `archivedQuerySchema`
type HiddenItem = {
  userBookId: string;
  workRef: string; // local work id
  title: string;
  authors: string[]; // names, in author order
  coverUrl: string | null;
};
type HiddenResponse = { items: HiddenItem[]; nextCursor: string | null };
```

Constants: `USER_SEARCH_MIN = 2`, `USER_SEARCH_QUICK_MAX = 5` (web), page size and max as `LIBRARY_PAGE_SIZE` and `LIBRARY_PAGE_MAX` (24 and 60) for both lists.

## Behavior

### User search API

- Needs a session (401 without). No other access rule: every account with a username that finished onboarding is searchable, whatever its visibility. The response carries no bio, email or counts, so a private profile leaks only name, username, image and the lock flag. This is the rule of ARCHITECTURE §8 ("Users (private ones show a lock)").
- The caller is left out of the results. Accounts without a username or without `onboardingCompletedAt` are left out.
- `q` is trimmed, a single leading `@` is removed, and the rest must be 2 to `SEARCH_QUERY_MAX` characters; otherwise 400 `VALIDATION_ERROR`. `%`, `_` and `\` in `q` match themselves (escaped).
- A row matches when the username starts with `q`, or the name starts with `q`, or any word of the name starts with `q`, all case-insensitive. A word starts after a space; hyphens and apostrophes do not start one.
- Order: exact username match, then username prefix, then name matches; inside each group by username ascending, then id (the integration tests assert this tiebreak). `total` counts all matches.
- Paging: `?limit=` 1–60, default 24. The cursor is opaque and holds the offset into this order (`domain/user-search-cursor.ts`); a malformed cursor is 400 `INVALID_CURSOR`. The order is stable enough for a list this size; a user created between two pages can shift one row, which is accepted.
- Counts against the `search` rate limit bucket (60 per minute per user).
- The query lives in `ProfilesRepository`, the recorded read exception of SPEC 41, which already reads `User`. The route is in `ProfilesModule` (`UserSearchController`). No new cross-module read is added.

### Hidden books API

- `GET /v1/library/hidden` returns the caller's active books (`archivedAt` null) with `hiddenFromProfile` true, newest `addedAt` first, then id. Archived books are not listed (they are hidden everywhere already). No session is 401. It acts only on the caller's rows, so there is no other-user case.
- Declared before `GET :id` in `LibraryController`, as `archived` is. The read is added to `LibraryListRepository` (a recorded exception for the library list reads); `GET /v1/library/archived` and the rest stay unchanged. No rate limit bucket (plain read).
- Unhiding uses the existing `PATCH /v1/library/{id}` with `{ hiddenFromProfile: false }`. Nothing new on the write side.

### Top-bar quick results

- Under the Books group a second group "Users" appears when the debounced query has at least `USER_SEARCH_MIN` characters. It shows up to 5 rows (avatar, name, @username, "Private" lock badge when private). A row is a link to `/u/{username}` and part of the listbox: arrow keys move across Books, then Users, then the "See all results" footer; Enter on a user row opens the profile.
- The two requests are independent. If the users request fails or returns nothing, the Users group is not drawn and the Books behavior does not change. If the books group is empty or failed and users match, the Users group still shows under the books message.
- The field keeps its accessible name ("Search books"). Recent searches stay text only.
- "See all results" and Enter in the field still open `/search?q=`, which opens on the Books tab.

### S2 search page

- When `q` is valid and no genre is set, the page shows two tabs: "Books" (no count, the API has no total) and "Users" with its count, "Users (3)". The tab is in the URL: `?tab=users`; an unknown value or no value is Books. A genre in the URL hides the tabs and the Users tab (genre chips are books only).
- The users request starts as soon as `q` is valid, also on the Books tab, so the count is ready. It is cached by query.
- Users tab: a list of rows (avatar, name, @username, "Private" badge with a lock icon). A row is a link to `/u/{username}`. "Load more" fetches the next page.
- States: **loading** row skeletons; **empty** "No users match ‘{query}’"; **error** message and Retry; a query shorter than 2 characters shows "Type at least 2 characters to search users" instead of calling the API. The tab count shows nothing while loading or on error.
- Tabs follow the ARIA tabs pattern (arrow keys, `aria-selected`, panel linked to its tab). Typing a new query keeps the active tab.

### Settings → Privacy

- New section "Privacy" at `/settings/privacy`, first in the sub-navigation (the order of S13 puts it before Tags). `/settings` opens it, replacing the Tags redirect.
- **Profile visibility.** A radio group "Public" and "Private" with a one-line description each ("Anyone signed in can see your library, reviews and highlights." / "Only people you approve can see them."). The value comes from `useMe`. A change calls `PATCH /v1/me/settings`, shows the toast "Privacy updated" and keeps the new value. A failure reverts the radio and shows an error toast. While a change is pending the group is disabled. A hint under the group: "Switching to Public accepts all pending follow requests."
- **Default annotation visibility.** The same control for highlights, bookmarks and notes: "Public" and "Private" ("Applies to new annotations of books set to inherit."). Same save, toast and failure rules.
- **Hidden books.** A list below a heading "Hidden from your profile": cover, title, authors and a button "Show on profile" per row, with "Load more". The button calls `PATCH /v1/library/{id}` with `{ hiddenFromProfile: false }`, then removes the row, toasts "Book shown on your profile" and refreshes the library caches and the own profile caches. A failure keeps the row and shows an error toast. Rows link nowhere (as the archived list).
- **States of the hidden list.** Loading: row skeletons. Empty: "No hidden books" and "Hide a book from its menu on the book page." Error: message and Retry. The two radio groups have their own loading skeleton (while `useMe` loads) and an error with Retry.
- Copy exists in EN and ES. No strings are hardcoded.

## Implementation plan

1. Shared: `user-search.ts` (query, item, response), `hiddenQuerySchema` (an alias of the archived query), `hiddenItemSchema`, response schemas, constants, tests.
2. Domain: `user-search-cursor.ts` and the query normaliser (`normalizeUserQuery`: trim, strip one `@`, length check, LIKE escape), unit tests.
3. API user search: `ProfilesRepository.searchUsers`, `ProfilesService.searchUsers`, `UserSearchController` with the `search` bucket, integration tests (prefix on username, prefix on name and on a later word, case, `@` prefix, self excluded, onboarding and no-username excluded, private shown with the flag and no extra fields, escape of `%` and `_`, order, paging without repeats, `total`, short q 400, bad cursor 400, 401, rate limit).
4. API hidden list: `LibraryListRepository.findHidden`, `LibraryListService.listHidden`, `GET hidden` before `GET :id`, integration tests (own hidden books only, archived and visible books left out, another user's hidden book never shown, newest first, paging, 401).
5. Web search: i18n keys EN and ES, `use-search-users.ts`, Users group in `QuickResults` and `TopBarSearch` (option kinds, keyboard order), tests.
6. Web S2: tabs, Users panel with its states, URL state, tests.
7. Web Settings → Privacy: `PrivacySettings` (two radio groups, hidden list), `SettingsShell` link and the `/settings` redirect, hooks, tests.
8. Docs: `ARCHITECTURE.md` (§7 module notes, §8 routes, "Not built yet" line), `docs/DESIGN.md` (Search behavior, S2, S13: the three "[F2]" tags are replaced by the built behavior), `ROADMAP.md`, and the `LibraryListRepository` bullet of `CLAUDE.md`, which gains `GET /v1/library/hidden`.
9. e2e: `user-search.spec.ts`, `privacy-settings.spec.ts`, helpers in `support/`, axe cases in `a11y.spec.ts`, a mobile case; fix existing tests that the `/settings` redirect or the quick results change.

## Acceptance criteria

- [x] `GET /v1/search/users?q=ali` returns users whose username or name (or a later word of the name) starts with `ali`, case-insensitive, with `total`.
- [x] A leading `@` in `q` is ignored; `%` and `_` match themselves only.
- [x] The caller, accounts without a username and accounts still onboarding never appear.
- [x] A private profile appears with `profileVisibility: "PRIVATE"` and no bio, email or counts.
- [x] Results order exact username, username prefix, name match; the next page continues without repeats.
- [x] A `q` under 2 characters is 400 `VALIDATION_ERROR`; a malformed cursor is 400 `INVALID_CURSOR`; no session is 401.
- [x] User search counts against the `search` bucket.
- [x] `GET /v1/library/hidden` lists only the caller's active hidden books, newest first, and answers 401 without a session.
- [x] A book archived or visible is not in the hidden list; another user's hidden book is never returned.
- [x] The top-bar quick results show up to 5 users under the books, and arrow keys and Enter reach and open a user row.
- [x] A failed or empty users request leaves the Books group unchanged.
- [x] `/search?q=…` shows the Books and Users tabs with the Users count; `?tab=users` opens Users; a genre hides the tabs.
- [x] The Users tab shows loading, empty, error with Retry, "Private" badges, "Load more", and a hint for a 1-character query.
- [x] `/settings` opens Privacy; the sub-navigation lists Privacy first.
- [x] Changing profile visibility or default annotation visibility saves at once, toasts "Privacy updated", and a failure reverts the control with an error toast.
- [x] Switching a private profile to public through the screen accepts its pending requests (the SPEC 43 rule).
- [x] "Show on profile" unhides the book, removes the row and the book appears on the own profile Library tab.
- [x] The hidden list shows loading, empty, error with Retry and "Load more".
- [x] No user-facing string is hardcoded; every new key exists in EN and ES.
- [x] `apps/e2e/tests/user-search.spec.ts` passes: quick results with users, keyboard to a user, open the profile, empty and error, tabs and count, paging, private badge, self and onboarding excluded, Spanish copy.
- [x] `apps/e2e/tests/privacy-settings.spec.ts` passes: both radios save and persist after reload, the effect on another user's view (private profile shows the lock), switch to public accepts a pending request, unhide a book, empty and error states, a failed save, Spanish copy, anonymous gets 401 on `GET /v1/library/hidden`, and a user's response never contains another user's hidden book.
- [x] `a11y.spec.ts` has the Users tab and Privacy in light and dark, and a mobile case checks no horizontal scroll on both.
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm test:e2e` pass.

### UI states: Quick results Users group

- [x] **Normal:** up to 5 rows with avatar, name, @username and the lock badge, inside the listbox.
- [x] **Loading:** N/A, the group is drawn only when rows exist (the Books group already shows the loading skeleton).
- [x] **Empty:** N/A, no matches draw no group.
- [x] **Error:** N/A, a failure draws no group; Books keep their own error state and Retry.
- [x] **Light theme:** legible and on tokens.
- [x] **Dark theme:** legible and on tokens.
- [x] **Mobile:** N/A, the top-bar field is hidden below 768px (the tab bar opens the search page, covered by the Users tab).
- [x] **Desktop:** the dropdown keeps the 260 px field anchor and scrolls inside if long.

### UI states: S2 Users tab

- [x] **Normal:** tabs with the Users count, rows with avatar, name, @username and badge.
- [x] **Loading:** row skeletons, no layout jump.
- [x] **Empty:** "No users match ‘{query}’".
- [x] **Error:** message and Retry.
- [x] **Light theme:** legible and on tokens.
- [x] **Dark theme:** legible and on tokens.
- [x] **Mobile:** tabs and rows fit, no horizontal scroll.
- [x] **Desktop:** content in the 880 px column.

### UI states: Settings → Privacy

- [x] **Normal:** two radio groups with the current values and the hidden list.
- [x] **Loading:** skeleton of the radio groups and row skeletons for the list.
- [x] **Empty:** "No hidden books" with its hint.
- [x] **Error:** message and Retry, for the settings and for the list separately.
- [x] **Light theme:** legible and on tokens.
- [x] **Dark theme:** legible and on tokens.
- [x] **Mobile:** sub-navigation as top tabs, rows fit, no horizontal scroll, 44 px touch targets.
- [x] **Desktop:** the 640 px column next to the 200 px sub-navigation.

## Decisions

- **Yes:** prefix match on username and name (and later words of the name). Cheap, predictable, matches how people type a handle. **No:** substring (noisy, cannot use an index later) and username only (cannot find by display name).
- **Yes:** offset cursor for user search, because the order is by rank. **No:** keyset cursor over a computed rank, which adds complexity for a list this small.
- **Yes:** the search query lives in `ProfilesRepository` (the SPEC 41 read exception already reads `User`). **No:** a new repository in `users`, which would add a fourth recorded exception or a cross-module read.
- **Yes:** show private profiles in search with a lock. The profile page already gates content and the response carries only name, username, image and the flag. **No:** hide private accounts, which would make private users unfindable by people they want to approve.
- **Yes:** Users count only on the Users tab and the request starts on the Books tab too. **No:** a Books count, because the books API has no total (DESIGN S2).
- **Yes:** `GET /v1/library/hidden` as its own route, mirroring `archived`. **No:** a `?hidden=true` filter on `GET /v1/library`, which interacts with status tabs, counts and tag filters.
- **Yes:** instant save with toast for the two radios. **No:** a Save button, which hides the effect of the switch to public from the user.
- **Yes:** no confirmation when switching to public; a hint states the effect. **No:** a dialog, because the switch is reversible and requests can be sent again.
- **Yes:** keep the top-bar accessible name "Search books" to avoid changing every existing test and label. The field still searches by text.
- **Yes:** recent searches stay text only and open the Books tab.

## Risks

| Risk | Mitigation |
| --- | --- |
| Two requests per keystroke burn the `search` bucket (60 per minute) | Both are debounced 250 ms, share the query, and the users request is cached; the bucket counts per user. |
| Offset cursor repeats or skips a row when accounts are created between pages | Accepted for a list this size; documented in the behavior section. |
| LIKE with user input | The normaliser escapes `%`, `_` and `\`, and the query is parametrised (Prisma raw with bound values). |
| Existing e2e tests rely on `/settings` opening Tags and on the quick results markup | Step 9 updates them in the same PR. |

## What is **not** in this spec

- A follow button in search rows.
- Fuzzy, substring or ranked-by-social-graph search.
- Settings → Profile, Account and Preferences.
- Anonymous user search.
- Notifications for follows and requests (M9).
- Public reviews on work pages (M8.6) and the server-rendered public profile (M8.7).
