# SPEC 41 — Profile read endpoints (M8.2)

> **Status:** Implemented
> **Depends on:** SPEC 31, SPEC 34, SPEC 40
> **Date:** 2026-12-11
> **Objective:** Serve a reader's profile header, library, reviews and highlights to whoever is allowed to see them.

## Scope

**In:**

- `GET /v1/users/{username}`, `/library`, `/reviews`, `/highlights`.
- Anonymous access, through a new `OptionalSessionGuard` in the auth module.
- Zod schemas in `packages/shared/src/profiles.ts`.
- `ProfilesModule` in `apps/api/src/modules/social` with controller, service and a read-only repository.
- Unit tests for the cursor, integration tests for every access rule, and `apps/e2e/tests/profiles.spec.ts`.
- Docs: `ARCHITECTURE.md` §7, §8 and §10, `ROADMAP.md` tick.

**Out of scope (for future specs):**

- Any web screen (M8.3).
- Four favorites: table, endpoint and header field (M8.3).
- Follow, unfollow, follower lists and requests (M8.3, M8.4).
- User search and privacy settings (M8.5).
- Reviews on the work page (M8.6) and the server-rendered profile (M8.7).
- Migrations.

## Data model

No database change. New shared contract:

```ts
type ProfileRelationship = 'SELF' | 'FOLLOWING' | 'REQUESTED' | 'NONE';

type ProfileHeader = {
  username: string;
  name: string;
  image: string | null;
  bio: string | null;
  profileVisibility: 'PUBLIC' | 'PRIVATE';
  followerCount: number;
  followingCount: number;
  booksReadThisYear: number;
  relationship: ProfileRelationship;
  canViewContent: boolean;
};

type ProfileBook = {
  workRef: string; // local work id
  title: string;
  authors: string[];
  coverUrl: string | null;
};

type ProfileLibraryItem = ProfileBook & {
  status: BookStatus;
  rating: number | null;
  readCount: number;
};

type ProfileReview = {
  id: string;
  book: ProfileBook;
  rating: number | null;
  body: string;
  containsSpoilers: boolean;
  createdAt: string;
  updatedAt: string;
};

type ProfileHighlight = {
  id: string;
  book: ProfileBook;
  page: number | null;
  percentBp: number | null;
  text: string;
  createdAt: string;
  notes: { id: string; body: string; createdAt: string }[];
};
```

The library response is `{ items, nextCursor, counts }`, with `counts` per status plus `ALL`. The other two are `{ items, nextCursor }`.

## Behavior

### Access

| Case | Header | Tabs |
| --- | --- | --- |
| Unknown username, or onboarding not completed | 404 `NOT_FOUND` | 404 `NOT_FOUND` |
| Public profile, any viewer | 200 | 200 |
| Private profile, owner or approved follower | 200 | 200 |
| Private profile, anyone else (anonymous included) | 200, `canViewContent: false`, `bio: null` | 403 `FORBIDDEN` |

- The username match ignores case.
- An invalid or expired session cookie counts as anonymous.
- A pending follow request gives no access. It only sets `relationship: 'REQUESTED'`.
- The decision comes from `ProfileAccessPolicy`.

### What the tabs show

The tabs show the same content to every viewer who may see them, the owner included.

- Books hidden from the profile and archived books never appear, nor do their reviews and highlights.
- **Library:** every status. `?status=` filters. Newest `addedAt` first. `counts` ignore the status filter.
- **Reviews:** `PUBLIC` reviews only, newest `createdAt` first.
- **Highlights:** highlights that resolve to `PUBLIC` (item, then book, then user default), newest `createdAt` first. Bookmarks never appear.
- **Notes:** a note appears only under a visible highlight, and only when it resolves to `PUBLIC` through `VisibilityResolver`. Oldest first.
- Tags, progress and reading dates are never returned.

### Header counts

- `booksReadThisYear` counts `FINISHED` readings dated in the current year of the owner's time zone. Rereads, hidden books and archived books count, as in the yearly goal.
- `followerCount` and `followingCount` count `Follow` rows, not requests.
- All three counts are returned also to a viewer who cannot see the content.

### Paging

`?cursor=&limit=`, `limit` 1–60, default 24. The cursor is opaque and holds the date and id of the last item. A malformed cursor is 400 `INVALID_CURSOR`. A bad query value is 400 `VALIDATION_ERROR`.

### Rate limit

No bucket, as other plain reads.

## Implementation plan

1. Add `packages/shared/src/profiles.ts` with its test and export it.
2. Add `OptionalSessionGuard`, `ProfilesModule` and the header endpoint with integration tests.
3. Add the keyset cursor in `social/domain` and the library tab with integration tests.
4. Add the reviews tab with integration tests.
5. Add the highlights tab with integration tests.
6. Update `ARCHITECTURE.md` (third read exception in §7, as built routes in §8, anonymous reads in §10).
7. End to end: add `apps/e2e/tests/profiles.spec.ts` with its helpers, and tick `ROADMAP.md`.

## Acceptance criteria

- [x] Each of the four routes returns 404 for an unknown username.
- [x] A signed-out visitor reads the header and the three tabs of a public profile.
- [x] A private profile returns 403 on the three tabs to a visitor, a non-follower and a pending requester.
- [x] An approved follower and the owner read the three tabs of a private profile.
- [x] A hidden book and an archived book appear in no tab, also for the owner.
- [x] A private review and a private highlight appear to nobody, also to the owner.
- [x] A public note under a private highlight does not appear.
- [x] A private note under a public highlight does not appear.
- [x] A highlight that inherits follows the book value, then the user default.
- [x] Each tab pages with `cursor` without repeats or gaps.
- [x] `ProfilesRepository` performs no write.
- [x] `apps/e2e/tests/profiles.spec.ts` passes: public read signed out, private 403, follower access, hidden book, private item.
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm test:e2e` pass.

UI states: N/A, the task has no screen.

## Decisions

- **Yes:** anonymous visitors read public profiles. Shareable links and M8.7 need it.
- **Yes:** a read-only repository in `social`, the third recorded exception to module boundaries. Filtering and paging happen in the database.
- **Yes:** the own profile shows what others see. Private content stays in Library and on book pages.
- **No:** orphan notes. A public note needs a public highlight.
- **Yes:** archived books are out of the tabs but count in `booksReadThisYear`.
- **Yes:** a private profile hides its bio from outsiders. DESIGN S11 lists avatar, name and counts only.
- **No:** favorites. M8.3 builds them with their UI.
- **Yes:** `ProfilesModule` is separate from `SocialModule`, so modules that only need the policies get no routes.

## What is **not** in this spec

- Screens, favorites, follow actions, user search, work-page reviews or server rendering.
