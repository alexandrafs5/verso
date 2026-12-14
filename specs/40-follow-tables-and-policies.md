# SPEC 40 — Follow tables and social access policies (M8.1)

> **Status:** Implemented
> **Depends on:** SPEC 07, SPEC 31
> **Date:** 2026-12-11
> **Objective:** Store follows and follow requests, and define who may see and follow whom as pure domain classes.

## Scope

**In:**

- `Follow` and `FollowRequest` Prisma models and one migration.
- `ProfileAccessPolicy` and `FollowPolicy` in `apps/api/src/modules/social/domain`, exported by `SocialModule`.
- Unit tests for both classes.
- An integration test for the table constraints.
- Docs: `ARCHITECTURE.md` §5.3 and §6, `ROADMAP.md` tick.

**Out of scope (for future specs):**

- Any endpoint, shared Zod schema or web change.
- A social repository or service.
- Accepting pending requests when a profile switches to public (the write is M8.4; the rule is here).
- Notifications and `follow.requested` events (M9.2).
- Follow rows in the seed script.
- Blocking users.
- How archived books show on profiles (M8.2).

## Data model

```prisma
model Follow {
  followerId  String
  followingId String
  createdAt   DateTime @default(now()) @db.Timestamptz(3)
  follower    User     @relation("Follower", fields: [followerId], references: [id], onDelete: Cascade)
  following   User     @relation("Following", fields: [followingId], references: [id], onDelete: Cascade)

  @@id([followerId, followingId])
  @@index([followingId])
}

model FollowRequest {
  id          String   @id // UUID v7, used by accept and decline
  requesterId String
  targetId    String
  createdAt   DateTime @default(now()) @db.Timestamptz(3)
  requester   User     @relation("FollowRequester", fields: [requesterId], references: [id], onDelete: Cascade)
  target      User     @relation("FollowTarget", fields: [targetId], references: [id], onDelete: Cascade)

  @@unique([requesterId, targetId])
  @@index([targetId])
}
```

The migration adds two CHECK constraints: `followerId <> followingId` and `requesterId <> targetId`.

## Behavior

### `ProfileAccessPolicy`

`viewerId` is `null` for an anonymous visitor. `owner` is `{ id, profileVisibility }`.

| Method | Returns true when |
| --- | --- |
| `canViewProfileContent(viewerId, owner, isApprovedFollower)` | the viewer is the owner, or the profile is public, or the viewer is an approved follower |
| `canViewBook(viewerId, owner, isApprovedFollower, { hiddenFromProfile })` | the viewer is the owner, or profile content is visible and the book is not hidden |
| `canViewItem(viewerId, owner, isApprovedFollower, { hiddenFromProfile, visibility })` | the viewer is the owner, or the book is visible and `visibility` is `PUBLIC` |
| `canShowOnWorkPage({ visibility, hiddenFromProfile }, { profileVisibility })` | the review is `PUBLIC`, its book is not hidden and the author profile is `PUBLIC` |

- `visibility` is already resolved. Annotations and notes go through `VisibilityResolver` first.
- An anonymous visitor is never an approved follower. The policy ignores the flag when `viewerId` is `null`.
- An approved follower of a public or private profile never sees private items.
- A follow made before the profile became private still counts as approved.
- An admin has no extra access.

### `FollowPolicy`

`follow(followerId, target, relation)` takes `target` as `{ id, profileVisibility }` and `relation` as `{ isFollowing, hasPendingRequest }`.

The checks run in this order.

| Case | Decision |
| --- | --- |
| `followerId` equals `target.id` | `{ action: 'REJECT', reason: 'SELF_FOLLOW' }` |
| already following | `{ action: 'NONE', state: 'FOLLOWING' }` |
| a request is pending | `{ action: 'NONE', state: 'REQUESTED' }` |
| target is public | `{ action: 'FOLLOW' }` |
| target is private | `{ action: 'REQUEST' }` |

`acceptsPendingRequests(from, to)` returns true only for a change from `PRIVATE` to `PUBLIC`.

Unfollow, cancel and remove follower are plain deletes with no policy decision. Removing a follower does not block them.

## Implementation plan

1. Add the two models and the `User` relations to `schema.prisma`. Create the migration and add the CHECK constraints. Add `follow-tables.integration.test.ts`.
2. Add `profile-access-policy.ts` and its unit test.
3. Add `follow-policy.ts` and its unit test.
4. Export both classes from `SocialModule` and `social/index.ts`. Update `ARCHITECTURE.md` and `ROADMAP.md`.
5. End to end: no new file. The task has no endpoint and no screen. The existing suite runs once at close.

## Acceptance criteria

- [x] `pnpm db:migrate` applies the migration with no drift afterwards.
- [x] The database rejects a duplicate `Follow` and a duplicate `FollowRequest` pair.
- [x] The database rejects a self-follow and a self-request.
- [x] Deleting a user deletes their follows and requests on both sides.
- [x] `ProfileAccessPolicy` unit tests cover owner, anonymous, follower and non-follower, for public and private profiles, hidden books and private items.
- [x] `FollowPolicy` unit tests cover every row of its table and all four visibility changes.
- [x] `SocialModule` exports both classes.
- [x] Neither class imports Nest or Prisma.
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm test:e2e` pass.

## Decisions

- **Yes:** tables and policies only. A repository without a caller would be dead code.
- **No:** new Playwright test. Nothing is reachable from a browser until M8.2 and M8.3.
- **Yes:** a repeated follow is a no-op. Double clicks stay harmless.
- **Yes:** CHECK constraints against self-follow, besides the policy. Other tables guard their rules the same way.
- **Yes:** `FollowRequest` has its own `id`. The accept and decline routes use `{id}`.
- **Yes:** `canViewBook` and `canViewItem` live in the policy. The hidden-book rule then has one home for M8.2.
- **No:** admin override. No document asks for it.

## What is **not** in this spec

- Endpoints, UI, repository, notifications, seed data or blocking.
