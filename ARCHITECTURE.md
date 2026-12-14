# Verso — Software Architecture

> Status: approved for F1 · Last updated: 2026-12-12
> Companion docs: `docs/DESIGN.md` (screens, visual identity), `ROADMAP.md` (task order), `CLAUDE.md` (rules for AI-assisted coding).

Verso is a personal-first reading platform. This document describes **how it is built**: stack, repository layout, data model, backend modules and classes, API, background jobs, security, testing and deployment.

Two constraints shape every decision:

1. **Everything runs on free tiers, with no credit card.** The app serves ~5 users and exists primarily as a portfolio project.
2. **Portfolio-grade engineering.** Clear layering, real business rules in testable domain classes, CI, typed contracts end to end.

---

## 1. Decisions at a glance

| Area | Choice | Why |
| --- | --- | --- |
| Language | TypeScript everywhere | One language, shared types across web and API |
| Monorepo | pnpm workspaces + Turborepo | Shared packages, cached builds and tests |
| Web | Next.js (App Router) on **Vercel Hobby** | SSR for landing and public profiles, free hosting |
| UI | Tailwind CSS + shadcn/ui, design tokens as CSS variables | Fast, accessible primitives; tokens from DESIGN.md |
| Client data | TanStack Query | Caching, retries, optimistic updates |
| i18n | next-intl (web) + shared message catalogs (`packages/i18n`) | English and Spanish; API also needs strings for emails and push |
| PWA | Serwist (service worker) + Web App Manifest + Web Push (VAPID) | Installable mobile experience with no native app |
| API | NestJS on **Render Free** | Modular structure, DI, guards; free web service |
| Database | PostgreSQL on **Neon Free** | Free, no card, scales to zero |
| ORM | Prisma | Typed client, migrations |
| Auth | Better Auth (email + password, Google) | Users live in our Postgres; sessions via cookies |
| Background jobs | **pg-boss** (queue inside Postgres) | No Redis to host; same database, transactional enqueue |
| Scheduling | **GitHub Actions cron** → `POST /internal/cron/tick` | Render Free sleeps, so in-process schedulers can't be trusted |
| File storage | **Supabase Storage Free** | Avatars and manual covers; no card required |
| Email | **Brevo HTTP API Free** (local: Mailpit) | Render Free blocks SMTP ports; Brevo works over HTTPS |
| Catalog source | Open Library API (no key); Wikidata and Wikipedia complete it (ADR-011) | Free; works/editions model matches ours |
| Validation & contracts | Zod schemas in `packages/shared`, OpenAPI generated from them | One source of truth for web, API and docs |
| Tests | Vitest (unit, integration), Playwright (e2e) | Fast, TS-native |
| CI | GitHub Actions (public repo) | Free, unlimited minutes for public repos |

What we deliberately **don't** use: Redis/BullMQ, WebSockets, native mobile app, paid email/storage, AI APIs (F5 only, not yet), Google Books (Open Library is enough).

---

## 2. System overview

```mermaid
flowchart LR
  subgraph Client["Browser / installed PWA"]
    UI["Next.js UI<br/>(React, TanStack Query)"]
    SW["Service worker<br/>(cache + Web Push)"]
  end

  subgraph Vercel["Vercel Hobby"]
    WEB["apps/web<br/>Next.js server<br/>SSR + /api/* proxy"]
  end

  subgraph Render["Render Free (sleeps after 15 min idle)"]
    API["apps/api<br/>NestJS<br/>REST + Better Auth<br/>+ pg-boss workers"]
  end

  NEON[("Neon Postgres<br/>app data + pgboss schema")]
  SUPA[("Supabase Storage<br/>avatars, covers")]
  OL["Open Library API"]
  BREVO["Brevo email API"]
  PUSH["Browser push services<br/>(FCM, Apple, Mozilla)"]
  GHA["GitHub Actions cron<br/>hourly tick"]

  UI -->|same-origin /api/*| WEB
  WEB -->|rewrite| API
  UI -. wake-up ping .-> API
  UI -->|direct upload with signed URL| SUPA
  API --> NEON
  API --> SUPA
  API --> OL
  API --> WM["Wikidata and Wikipedia"]
  API --> BREVO
  API --> PUSH
  PUSH --> SW
  GHA -->|POST /internal/cron/tick| API
```

The service worker and Web Push in the diagram are F1.5 and are not built yet.

### Request path and cookies

The browser only ever talks to the web origin (e.g. `verso-app.vercel.app`). `next.config` rewrites `/api/:path*` to the Render API. Session cookies are therefore **first-party** (`SameSite=Lax; Secure; HttpOnly`), which avoids third-party cookie blocking in Safari without owning a domain.

### Cold starts (Render Free)

Render spins the API down after 15 minutes without traffic; waking takes up to ~1 minute. Mitigations, all built in F1:

1. **Wake-up ping:** the landing page and sign-in page fire `GET /api/health` (fire-and-forget; the web rewrite maps it to `{API_URL}/health`) on load, so the API is warming while the user reads or types.
2. **Waking state in the UI:** the API client marks any request taking > 3 s; the app shows a sober banner: "Waking up the server. This can take up to a minute." (EN/ES). Requests that fail with 502/503/504 are retried with backoff for up to 75 s before showing the error state. The API's own `503 CATALOG_UNAVAILABLE` and `STORAGE_UNAVAILABLE` are not retried: the API is awake, so the error state shows at once.
3. **Aggregated endpoints:** `GET /v1/home` returns everything the Home screen needs in one call, so a cold start costs one slow request, not six.

### Scheduling while the API sleeps

pg-boss's built-in scheduler only runs while the process is awake, so **no business schedule depends on it**. A GitHub Actions workflow calls `POST /internal/cron/tick` every hour with a shared secret. The tick wakes the API and enqueues whatever is due (reminders, cleanup, storage keep-alive). Jobs then run in-process via pg-boss.

---

## 3. Free-tier budget

| Service | Free allowance (Nov 2026) | Verso usage estimate | Risk and mitigation |
| --- | --- | --- | --- |
| Vercel Hobby | Non-commercial personal use | Tiny | Keep it non-commercial |
| Render Free | 750 instance-hours/month, sleeps after 15 min idle, **no outbound SMTP** | Hourly tick keeps it awake ≤ ~15 min/hour + real use | Cold starts (see above); email via HTTPS API. The instance has 512 MB and 0.1 CPU, so the API keeps its boot light (§14) |
| Neon Free | 1 GB storage per project, 100 CU-hours/month, scale to zero after 5 min | API awake ~8 h/day × 0.25 CU ≈ 60 CU-h/month | Keep compute at 0.25 CU; pg-boss polling only while API is awake |
| Supabase Free | Storage for small files; free projects can pause after inactivity | < 100 MB | Daily tick lists the bucket to register activity; verify current pause rule at setup |
| Brevo Free | 300 emails/day | A few per week | Single verified sender (the Verso Gmail address) |
| GitHub Actions | Unlimited minutes for public repos | CI + hourly cron | Keep the repo public |
| Open Library | Free, no key, asks for a descriptive User-Agent | Search and metadata | Cache responses in Postgres; batch imports at ~1 req/s |
| Wikidata and Wikipedia | Free, no key, asks for a descriptive User-Agent | Work, series and author pages | Cache 30 days; best effort, 3 s budget |

If any free tier changes, each integration sits behind an interface (`EmailProvider`, `FileStorage`, `JobQueue`, `CatalogProvider`), so swapping a provider touches one class.

---

## 4. Repository layout

```
verso/
├─ apps/
│  ├─ web/                     Next.js app (UI, SSR, /api proxy, PWA)
│  ├─ api/                     NestJS app (REST, auth, jobs)
│  └─ e2e/                     Playwright browser tests (see its README)
├─ packages/
│  ├─ shared/                  Zod schemas, enums, DTO types, pure helpers used by both apps
│  ├─ i18n/                    en.json / es.json message catalogs (UI, emails, push)
│  └─ config/                  tsconfig bases, ESLint and Prettier configs
├─ docs/
│  ├─ DESIGN.md                Design specification (exported)
│  ├─ design/                  Visual reference exported from Claude Design
│  └─ adr/                     Architecture decision records (one file per decision)
├─ specs/                      One spec per piece of work, numbered
├─ .github/workflows/          ci.yml, cron-tick.yml
├─ docker-compose.yml          Local Postgres + Mailpit
├─ ARCHITECTURE.md
├─ ROADMAP.md
├─ CLAUDE.md
└─ README.md
```

### apps/api

Folders of later milestones (`infra/push`, F1.5) do not exist yet.

```
apps/api/src/
├─ main.ts                     bootstrap: helmet, CORS, pino, global pipes/filters
├─ app.module.ts
├─ common/                     cross-cutting: errors, filters, pipes, events, origin check, rate limit
├─ config/                     environment schemas
├─ infra/
│  ├─ prisma/                  PrismaService, transaction helper
│  ├─ jobs/                    JobQueue interface + PgBossJobQueue
│  ├─ email/                   EmailProvider interface + BrevoEmailProvider + SmtpEmailProvider (Mailpit, local only)
│  ├─ storage/                 FileStorage interface + SupabaseFileStorage
│  ├─ push/                    PushSender (web-push, VAPID; F1.5, not built)
│  ├─ catalog/                 CatalogProvider interface + OpenLibraryProvider + ExternalCacheRepository
│  └─ enrichment/              BookEnrichmentProvider interface + WikimediaProvider
└─ modules/
   ├─ auth/  users/  catalog/  library/  reading/  annotations/
   ├─ reviews/  stats/  social/  notifications/  imports/  exports/
   ├─ admin/  cron/  maintenance/  health/
```

Each module follows the same internal layout:

```
modules/reading/
├─ reading.module.ts
├─ reading.controller.ts       HTTP only: parse, validate, call service, map response
├─ reading.service.ts          use cases; transactions; calls domain + repositories
├─ reading.repository.ts       Prisma queries only
├─ domain/                     pure classes, no Nest, no Prisma (unit tested)
│  ├─ progress.ts
│  ├─ reading-lifecycle.ts
│  └─ streak-calculator.ts
└─ reading.service.integration.test.ts   integration tests (real Postgres)
```

**Layering rule:** controller → service → (domain, repository). Controllers never touch Prisma. Domain classes never import Nest or Prisma. Cross-module calls go through the other module's exported service, never its repository.

### apps/web

```
apps/web/src/
├─ app/
│  ├─ (marketing)/page.tsx                 Landing (SSR, always-dark hero)
│  ├─ (auth)/sign-in | sign-up | verify-email | forgot-password | reset-password
│  ├─ onboarding/[step]/
│  ├─ (app)/                               authenticated shell: top bar (desktop), bottom tabs (< 768px)
│  │  ├─ home/  search/  works/[ref]/  authors/[ref]/  series/[id]/
│  │  ├─ library/  library/[id]/  books/new/
│  │  ├─ stats/  notifications/  settings/{profile,account,preferences,privacy,tags,goal,data,delete}/
│  │  ├─ import/  admin/  admin/manual-books/[workId]/
│  ├─ u/[username]/                        public profile for visitors and readers (SSR header + Open Graph image), outside (app)
│  └─ manifest.ts  sw.ts                    F1.5, not built
├─ components/
│  ├─ ui/                      shadcn primitives restyled with Verso tokens
│  ├─ shell/                   top bar, bottom tabs, avatar menu, waking banner
│  └─ verso/                   BookCover, GeneratedCover, RatingInput, RatingDisplay, ProgressBar,
│                              AddToLibraryButton, StatusDropdown, LockToggle, TagChip, Streak, ...
├─ features/                   per-domain hooks and components (library/, reading/, social/, ...)
├─ lib/
│  ├─ api-client.ts            typed fetch; parses responses with shared Zod schemas; waking-state logic
│  ├─ query-keys.ts
│  └─ auth-client.ts           Better Auth client
└─ styles/tokens.css           color, type and radius tokens from DESIGN.md (light + dark)
```

Rendering strategy: the landing page and public profiles are server-rendered (SEO, link previews). Everything behind sign-in is client-rendered with TanStack Query, which keeps the Vercel side thin and makes the app shell cacheable by the service worker.

---

## 5. Domain model

### 5.1 Core concepts

- **Work** = a book as an idea. **Edition** = a specific printing (ISBN, language, page count). Search and book pages work at **work** level.
- The catalog stores only works and editions that a user actually added (or that the admin approved). Search, work pages and the edition list read Open Library through a Postgres-backed cache; nothing is persisted until a user adds a book.
- **UserBook** = a work in a user's library: status, rating, review, tags, privacy settings. Exactly one per user per work.
- **Reading** = one read-through of a UserBook. Rereads create a new Reading. At most one Reading is in progress per UserBook.
- **ReadingSession** = a manual progress log on a local date. Sessions drive streaks and stats.
- **Annotation** = a Highlight (literal text) or a Bookmark (page only). **Notes** hang from annotations (many per annotation).

### 5.2 Entity-relationship diagram (F1)

```mermaid
erDiagram
  User ||--o{ UserBook : owns
  User ||--o{ Tag : creates
  User ||--o{ YearlyGoal : sets
  User ||--o{ ProfileFavorite : pins
  User ||--o{ Follow : "follower / following"
  User ||--o{ FollowRequest : "requester / target"
  User ||--o{ Notification : receives
  User ||--o{ ImportJob : runs

  Work ||--o{ Edition : has
  Work }o--o{ Author : "WorkAuthor"
  Work }o--o{ Genre : "WorkGenre"
  Work }o--o| Series : "belongs to"

  UserBook }o--|| Work : references
  UserBook }o--|| Edition : "current edition"
  UserBook ||--o{ Reading : has
  UserBook }o--o{ Tag : "UserBookTag"
  UserBook ||--o{ Annotation : has
  UserBook ||--o| Review : has
  Reading ||--o{ ReadingSession : has
  Annotation ||--o{ Note : has
  ImportJob ||--o{ ImportItem : has
```

### 5.3 Tables (F1)

Conventions: primary keys are UUID v7 strings (`id`); timestamps are `timestamptz` in UTC (`createdAt`, `updatedAt`); enums are Postgres enums via Prisma; soft-delete only where stated.

**Auth (managed by Better Auth, extended):**

| Table | Key columns |
| --- | --- |
| `User` | `email` (unique), `emailVerified`, `name` (display name), `image` (avatar URL), **extended:** `username` (unique, citext), `bio`, `role` (USER, ADMIN), `profileVisibility` (PUBLIC, PRIVATE), `defaultAnnotationVisibility` (PUBLIC, PRIVATE), `ratingStyle` (STARS_WHOLE, STARS_HALF, STARS_QUARTER, DECIMAL_10, HUNDRED), `progressStyle` (PAGES, PERCENT), `locale` (en, es), `theme` (SYSTEM, LIGHT, DARK), `timeZone` (IANA, e.g. America/Hermosillo), `reminderEnabled`, `reminderTime` (HH:mm), `onboardingCompletedAt` |
| `Session`, `Account`, `Verification` | Better Auth defaults (Account holds the Google link) |

**Catalog:**

| Table | Key columns |
| --- | --- |
| `Work` | `title`, `subtitle`, `description`, `firstPublishYear`, `olWorkKey` (unique, nullable), `source` (OPEN_LIBRARY, MANUAL), `catalogStatus` (PUBLIC, PRIVATE), `reviewStatus` (NONE, PENDING, APPROVED, REJECTED, MERGED), `createdById` (manual books), `mergedIntoId`, `seriesId`, `seriesPosition` (decimal) |
| `Edition` | `workId`, `isbn10`, `isbn13` (unique, nullable), `title`, `publisher`, `publishYear`, `language` (ISO 639-1), `pageCount` (nullable), `format` (PAPERBACK, HARDCOVER, EBOOK, OTHER), `coverUrl`, `olEditionKey` (unique, nullable), `source`, `createdById` |
| `Author` | `name`, `bio`, `birthYear`, `deathYear`, `photoUrl`, `olAuthorKey` (unique, nullable) |
| `WorkAuthor` | `workId`, `authorId`, `position` |
| `Genre`, `WorkGenre` | `slug` (unique), `name`; join table |
| `Series` | `name`, `olSeriesKey` (nullable) |
| `ExternalCache` | `key` (unique, e.g. `ol:search:<hash>`), `payload` (jsonb), `expiresAt`, `createdAt` |

**Library and reading:**

| Table | Key columns |
| --- | --- |
| `UserBook` | `userId`, `workId`, `editionId`, `status` (READING, READ, WANT_TO_READ, ABANDONED), `rating` (int 0–100, nullable), `hiddenFromProfile`, `annotationVisibility` (INHERIT, PUBLIC, PRIVATE), `progressStyle` (PAGES, PERCENT, nullable: null means "use `User.progressStyle`"; set when the user switches the toggle in the Log progress modal, see DESIGN S9), `archivedAt` (nullable, soft delete), `addedAt`; **unique** (`userId`, `workId`); CHECK `rating`; deleting a `Work` or `Edition` in use is restricted; saving a book checks that the edition belongs to the work (`CatalogService`, SPEC 20) |
| `Reading` | `userBookId`, `number` (1, 2, …), `state` (IN_PROGRESS, FINISHED, ABANDONED), `startedOn` (date, nullable), `finishedOn` (date, nullable), `currentPage` (nullable), `percentBp` (int 0–10000, basis points); unique (`userBookId`, `number`); partial unique index: one IN_PROGRESS per `userBookId` (Prisma `partialIndexes` preview feature); CHECK `percentBp` and `currentPage` |
| `ReadingSession` | `readingId`, `userId` (denormalized for streak and stats queries), `localDate` (date in the user's time zone at write time), `pageCount` (nullable, the edition's page count when logged), `fromPage`, `toPage`, `fromPercentBp`, `toPercentBp`, `pagesRead` (int, nullable, derived). `to*` is what the reader logged; `from*` and `pagesRead` are derived by `SessionLedger` from the other sessions of the reading and recomputed after every write; CHECKs on the ranges (SPEC 26) |
| `Tag` | `userId`, `name` (citext, so unique ignoring case), `color` (WINE, TOBACCO, BRASS, FOREST, NAVY, OXBLOOD, SLATE, SAND); unique (`userId`, `name`). The API limits names to 1–30 characters and a user to 50 tags (SPEC 23) |
| `UserBookTag` | `userBookId`, `tagId` |
| `ProfileFavorite` | `userId`, `workId`, `position` (1–4, CHECK); PK (`userId`, `position`), unique (`userId`, `workId`); deleting the user or the work cascades. A row stays when its book is archived or hidden; the profile header leaves it out until the book returns (SPEC 42) |
| `YearlyGoal` | `userId`, `year`, `targetBooks`; unique (`userId`, `year`) |

**Annotations and reviews:**

| Table | Key columns |
| --- | --- |
| `Annotation` | `userBookId`, `userId`, `type` (HIGHLIGHT, BOOKMARK), `page` (nullable), `percentBp` (nullable, for books without page count), `text` (highlights only), `visibility` (INHERIT, PUBLIC, PRIVATE), `isFavorite` (used from F2); CHECKs: `page` or `percentBp` is set, `page` is 0 or more, `percentBp` is 0–10000, a highlight has non-blank `text` and a bookmark has none; deleting the `UserBook` or the user cascades (SPEC 31) |
| `Note` | `annotationId`, `userId`, `body` (text), `visibility` (INHERIT, PUBLIC, PRIVATE); CHECK non-blank `body`; deleting the annotation cascades |
| `Review` | `userBookId` (unique), `userId`, `workId` (denormalized for the work page), `body`, `visibility` (PUBLIC, PRIVATE; default PRIVATE), `containsSpoilers` (required when PUBLIC); CHECKs: non-blank `body`, a PUBLIC review has a spoiler answer; deleting the `UserBook` or the user cascades (SPEC 34) |

**Social and notifications:**

| Table | Key columns |
| --- | --- |
| `Follow` | `followerId`, `followingId`, `createdAt`; PK (`followerId`, `followingId`); CHECK no self-follow; deleting either user cascades (SPEC 40) |
| `FollowRequest` | `id`, `requesterId`, `targetId`, `createdAt`; unique pair; CHECK no self-request; deleted on accept/decline/cancel; deleting either user cascades (SPEC 40) |
| `Notification` | `id` (UUID v7), `userId` (recipient), `type` (FOLLOW_REQUEST, NEW_FOLLOWER, FOLLOW_ACCEPTED, IMPORT_FINISHED, MANUAL_BOOK_APPROVED), `actorId` (nullable), `data` (jsonb: `{ requestId }` for FOLLOW_REQUEST, `{ importId }`, `{ workId, title }`), `readAt`, `createdAt`; indexes (`userId`, `createdAt` desc, `id` desc) and (`userId`, `readAt`); deleting the recipient or the actor cascades (SPEC 48) |

**Imports:**

| Table | Key columns |
| --- | --- |
| `ImportJob` | `userId`, `source` (GOODREADS), `status` (AWAITING_MAPPING, QUEUED, RUNNING, COMPLETED, FAILED), `detectedShelves` (jsonb), `shelfMapping` (jsonb), `totalRows`, `processedRows`, `importedCount`, `needsReviewCount`, `error`, `finishedAt` |
| `ImportItem` | `importJobId`, `rowIndex`, `raw` (jsonb), `status` (PENDING, IMPORTED, NEEDS_REVIEW, RESOLVED, SKIPPED), `userBookId` (nullable), `message` |

Built in SPEC 54: ids are UUID v7; `totalRows` counts parsed rows only (rows the parser rejects are `SKIPPED` items, not counted); `ImportItem.userBookId` has no foreign key (a deleted `UserBook` leaves a stale id that nothing reads); deleting the user or the job cascades. SPEC 55 adds `ImportJob.heartbeatAt` (nullable, set by the worker after every row). Item `message` codes written by the job: `ALREADY_IN_LIBRARY` (item `SKIPPED`, or `RESOLVED` when a review row turns out to be there; SPEC 56), `NO_MATCH`, `PROVIDER_UNAVAILABLE` and `IMPORT_ERROR` (item `NEEDS_REVIEW`), `RATING_IGNORED` and `TAGS_TRUNCATED` (item `IMPORTED`, informational).

pg-boss creates and owns its own `pgboss` schema.

### 5.4 Tables added in later phases (not migrated in F1)

| Phase | Tables |
| --- | --- |
| F1.5 PWA | `PushSubscription` (`userId`, `endpoint` unique, `p256dh`, `auth`, `userAgent`). `User.reminderEnabled` and `reminderTime` already exist and stay unused until then |
| F2 Wrapped | `WrappedSnapshot` (`userId`, `year`, `data` jsonb, `generatedAt`); `User.quoteOfYear` per year via `WrappedSnapshot` |
| F3 Feed | `Activity` (`actorId`, `type`, `entityType`, `entityId`, `createdAt`), `ActivityLike`, `ActivityComment` |
| F4 Clubs | `Club` (visibility PUBLIC/INVITE_ONLY, `inviteCode`), `ClubMember` (role CREATOR/MEMBER), `ClubBook` (dates, weekly goals, `chapters` jsonb), `ClubMemberProgress` (chapter reached), `ClubThread` (per chapter), `ClubPost`, `ClubVote`, `ClubVoteOption`, `ClubBallot` |
| F5 Recommendations | `Recommendation` (`userId`, `workRef`, `reason`, `batchId`), `RecommendationFeedback` (NOT_INTERESTED) |

Open question for F4 (decide before building it): chapter-based spoiler protection needs chapter progress, while F1 tracks pages. Proposed: each club book stores a chapter list, and members report "I'm at chapter N" inside the club, independent of page progress.

---

## 6. Business rules and domain classes

All of these are **pure TypeScript classes** with no framework imports, covered by unit tests. They are the heart of the project and the best interview material.

| Class | Location | Responsibility |
| --- | --- | --- |
| `Rating` | `packages/shared/src/rating.ts` | Value object, 0–100. `fromInput(style, value)`, `format(style)`. Conversions: whole stars = steps of 20, half = 10, quarter = 5; 1–10 with one decimal = value / 10; 1–100 = value. Shared so web and API format identically. |
| `Progress` | `apps/api/.../reading/domain/progress.ts` | Value object holding page and/or basis points. `fromPage(page, pageCount)`, `fromPercent(bp, pageCount?)`, `toPercent()`, `convertTo(pageCount)` for edition changes (150/300 → 200/400), `pagesSince(previous)`. Without `pageCount`, progress is percent-only. |
| `ReadingLifecycle` | `.../reading/domain/reading-lifecycle.ts` | State machine for a UserBook's status and readings (see below). Returns the list of changes to persist; the service applies them in one transaction. |
| `StreakCalculator` | `.../reading/domain/streak-calculator.ts` | Input: distinct session `localDate`s and "today" in the user's time zone. Output: current streak, longest streak, last 7 days. No grace days: a day without a session breaks the streak; today without a session doesn't break it yet. |
| `VisibilityResolver` | `.../social/domain/visibility-resolver.ts` | Resolves an item's effective visibility: item → parent annotation (for notes) → UserBook `annotationVisibility` → user `defaultAnnotationVisibility`. `INHERIT` walks up; the user level is never INHERIT. Returns the value and the level that decided it (`ITEM`, `ANNOTATION`, `BOOK`, `USER`). |
| `ProfileAccessPolicy` | `.../social/domain/profile-access-policy.ts` | `canViewProfileContent(viewer, owner, isApprovedFollower)`: owner always; public profile everyone; private profile only approved followers. `canViewBook`: hidden books (`hiddenFromProfile`) never show to others. `canViewItem`: others see only `PUBLIC` annotations, notes and reviews of visible books. `canShowOnWorkPage(review, author)`: only PUBLIC reviews of non-hidden books by PUBLIC profiles. |
| `FollowPolicy` | `.../social/domain/follow-policy.ts` | Following a public profile creates a `Follow`; a private profile creates a `FollowRequest`; a repeated follow does nothing. Switching a profile to public accepts all pending requests (SPEC 43: `UsersService.updateSettings` emits `profile.visibility-changed` only when the value changed, and `FollowListener` in `social` accepts every request in one transaction and emits `follow.accepted` for each). No self-follow. Removing a follower deletes the `Follow` without blocking. |
| `GoodreadsCsvParser` | `.../imports/domain/goodreads-csv-parser.ts` | Parses the Goodreads export (Title, Author, ISBN, ISBN13, My Rating, Exclusive Shelf, Bookshelves, Date Read, Date Added, Read Count, My Review, Number of Pages). Strips Goodreads' `="..."` ISBN wrapping. `parse(text)` returns `{ rows, errors }`: typed rows (ratings 0–5 as in the file, dates `YYYY-MM-DD`, shelves split and deduplicated), per-row errors `MISSING_TITLE` and `INVALID_RATING`; throws `GoodreadsFormatError` when `Title`, `Author` or `Exclusive Shelf` is missing. Columns are found by header name (SPEC 53). |
| `ShelfMapper` | `.../imports/domain/shelf-mapper.ts` | Default mapping: read → READ, currently-reading → READING, to-read → WANT_TO_READ; shelves named like dnf, abandoned, did-not-finish → ABANDONED; all other shelves → tags. User can override per shelf. `ratingToScore`: star rating × 20 → 0–100, 0 stars → `null`. `defaultMapping(rows)` builds a `ShelfMapping` keyed by `shelfKey(name)`; `resolve(row, mapping)` returns `{ status, tags }`: the exclusive shelf gives the base status, a custom shelf mapped to a status overrides it (priority ABANDONED, READING, READ, WANT_TO_READ), no status falls back to READ with a `dateRead` else WANT_TO_READ (SPEC 53). |
| `ShelfDetector` | `.../imports/domain/shelf-detector.ts` | `detect(rows)` lists the distinct shelves (`shelfKey`) of a parsed file in first-seen order: first spelling as `name`, `count` of rows that carry it (once per row), `exclusive` when any row has it as Exclusive Shelf. `defaultMapping(shelves)` is the `ShelfMapper` default built from the detected names (SPEC 54). |
| `BookMatcher` | `.../imports/domain/book-matcher.ts` | `pick(row, candidates)` accepts only the top Open Library search result, and only when the normalized title is equal (lowercase, no diacritics, `(Series, #n)` tail and subtitle after `:` removed) and the last word of the first Goodreads author equals the last word of one result author. `searchQuery(row)` builds the search text (SPEC 55). |
| `ImportRowPlanner` | `.../imports/domain/import-row-planner.ts` | `plan(row, mapping, today)` returns what a row becomes: status and tags from `ShelfMapper.resolve` (each tag with the color of its shelf, `SLATE` by default; SPEC 56); for `READ`, `readCount` finished readings (1 to 20), only the last dated with `dateRead ?? dateAdded` (dropped when after today); rating and review only for `READ` and `ABANDONED` (a rated book not read gets note `RATING_IGNORED`) (SPEC 55). |
| `validateMapping` | `.../imports/domain/import-mapping.ts` | `validateMapping(detected, mapping)` passes only when the mapping has exactly the detected shelf keys; otherwise returns the `missing` and `unknown` keys (SPEC 54). |
| `GeneratedCover` | `packages/shared/src/generated-cover.ts` | Deterministic color (from a title hash) out of {wine, tobacco, forest, navy, oxblood, slate} for books without a cover. |
| `UsernamePolicy` | `.../users/domain/username-policy.ts` | 3–20 chars, lowercase letters, digits, underscore; reserved words (admin, api, settings, u, …). |

### 6.1 Status and reading lifecycle

```mermaid
stateDiagram-v2
  [*] --> WANT_TO_READ: add (default)
  [*] --> READING: add as Reading (starts Reading #1)
  [*] --> READ: add as Read (finished Reading, dates optional)
  [*] --> ABANDONED: add as Abandoned (abandoned Reading, no dates)
  WANT_TO_READ --> READING: start (new Reading)
  READING --> READ: finish (Reading FINISHED, finishedOn = today)
  READING --> ABANDONED: abandon (Reading ABANDONED, keeps page)
  ABANDONED --> READING: resume (same Reading, from saved page)
  ABANDONED --> READING: start over (new Reading from 0)
  READ --> READING: reread (new Reading #n+1)
  READING --> WANT_TO_READ: manual change (Reading discarded if no sessions or progress, else ABANDONED)
  READ --> WANT_TO_READ: manual change (history stays)
  ABANDONED --> WANT_TO_READ: manual change (history stays)
  WANT_TO_READ --> READ: manual change (unknown finish date)
  ABANDONED --> READ: manual change (unknown finish date)
  WANT_TO_READ --> ABANDONED: manual change
  READ --> ABANDONED: manual change
```

Status changes (SPEC 19):

- Every status reaches every other status. Choosing the current status changes nothing. A change that matches a named action (start, finish, abandon, resume, reread) behaves like it.
- A named action called from any other status is an error, and so is an inconsistent stored state (a READING book without exactly one open reading, an open reading on any other status, an ABANDONED book whose latest reading is not abandoned, a READ book without a finished reading).
- To Read without an open reading, first match wins: an empty abandoned latest reading (no dates, progress or sessions) is deleted when a finished one exists; a WANT_TO_READ book that already has a finished reading changes status only; an abandoned latest reading becomes FINISHED with no finish date; a book without readings gets a FINISHED reading with no dates.
- To ABANDONED without an open reading: the latest reading is reused if it is abandoned, and it is empty or no finished one exists. Otherwise an ABANDONED reading with no dates is created. So a READ book toggled through statuses other than READING never gains a read.
- Every reading that becomes FINISHED gets `percentBp` 10000. A new reading takes the highest number plus one and no progress.
- A new IN_PROGRESS reading (add as Reading, start, start over, reread) has `startedOn` = today. Abandon and resume keep progress and `startedOn`, even when it is unknown.
- Dates given when adding a book apply only to add as Read.

Rules:

- Logging progress that reaches the last page or 100% returns `suggestFinish: true`; the UI asks "Did you finish it?" and calls `finish`.
- "Read ×N" = count of FINISHED readings.
- Books marked READ with no finish date count in all-time stats (totals, genres, authors, records) but not in any dated range or per-month and per-year chart.
- ABANDONED readings never count in stats.
- Rating and review are per UserBook (one each, editable), not per reading.
- `BookPermissions` (`library/domain/book-permissions.ts`) decides what can be added from the readings, not the status: a highlight, bookmark or note needs any reading; a first rating or review needs a `FINISHED` or `ABANDONED` one. Only creation is gated: existing items can always be edited and deleted. `GET /v1/library/{id}` answers `canAnnotate` and `canReview`.
- Changing the edition converts the progress of the in-progress and the abandoned readings that have any, through `Progress.convertTo` (the percent stays, the page is recomputed, or dropped without a page count). Finished readings and past sessions are not touched (SPEC 26). Every highlight and bookmark keeps its percent and takes the new page in the same transaction (SPEC 32).
- Removing a book: **archive** sets `archivedAt` (hidden everywhere, restorable from Settings) or **delete permanently** cascades readings, sessions, annotations, notes, review and tags.

### 6.2 Stats rules

Computed from SQL reads of `ReadingSession` and `Reading` and aggregated by pure classes in `stats/domain` (no precomputed tables), cached per user in `ExternalCache` for 10 minutes and invalidated on writes (SPEC 36). Archived and hidden books count.

- Books finished = FINISHED readings with `finishedOn` in range; all time also counts the undated ones.
- Pages read = pages of the sessions in range: the stored `pagesRead`, else the percent range on the edition page count when known, else nothing. Home's month uses the same rule (`sessionPages`).
- Pace = pages read / days in range with at least one session. Home uses the same average for the current month.
- Longest streak = the longest run of consecutive session dates inside the range.
- Genres (top 8) and authors (top 5) = from finished readings in range.
- Records: longest book (page count), fastest read (pages/day from `startedOn` to `finishedOn`, both counted), highest-rated.
- Calendar heatmap = pages per `localDate`.
- Invalidation: every write that changes books, readings, sessions, ratings, editions, the yearly goal or the time zone emits `library.changed` after commit; `stats` forgets that user's keys.

---

## 7. Backend modules

| Module | Responsibilities | Main collaborators |
| --- | --- | --- |
| `auth` | Mounts Better Auth at `/api/auth/*`; `SessionGuard` (sets `req.user`), `AdminGuard`, `@CurrentUser()` decorator; sends verification, reset and email-change emails through `EmailProvider` | users, infra/email |
| `users` | Me, settings, onboarding, username availability, avatar upload URL, delete account | infra/storage, catalog |
| `catalog` | Book and author search, work and edition reads (cached), ISBN resolution, authors, series, the viewer's `libraryStatus` on those reads, persisting works and editions when added, manual book creation | infra/catalog, library (`LibraryStatusModule` only) |
| `library` | UserBooks, status changes (via `ReadingLifecycle`), tags, favorites, goals, archive and delete, Home aggregate | catalog, reading, users (the yearly goal), annotations, reviews |
| `reading` | Readings, sessions, progress, streak | — (`library` depends on it) |
| `annotations` | Highlights, bookmarks, notes, visibility toggles (routes and `UserBook` lock live in `library`, SPEC 32) | reading (positions), social (visibility) |
| `reviews` | The review of a library book: read, write, delete (routes and `UserBook` lock live in `library`, SPEC 34); the public review list of a work page, `GET /v1/works/{ref}/reviews` (SPEC 45) | catalog (resolves the ref), social (`ProfileAccessPolicy`); reads user and library tables |
| `stats` | Stats and calendar queries, their cache and its invalidation | users (the yearly goal); reads reading, library and catalog tables |
| `social` | Public profiles, user search, follow, requests, followers lists, remove follower, privacy policies | notifications |
| `notifications` | In-app notifications, unread count; push subscriptions and dispatch in F1.5 | infra/jobs |
| `imports` | Goodreads upload, shelf detection, mapping, background processing, review queue | catalog, library, users, infra/jobs |
| `exports` | Library export as CSV or JSON (SPEC 57): each owning module reads its own tables through an exported service, the file is built in memory (synchronous at this scale) | library, catalog, reading, annotations, reviews |
| `admin` | Manual books queue: approve, reject, merge (SPEC 51) | catalog (`CatalogService`), auth guards |
| `cron` | `POST /internal/cron/tick`, protected by `CRON_SECRET`; enqueues due jobs | infra/jobs |
| `maintenance` | `maintenance.cleanup` task and worker: expired `ExternalCache`, old notifications, old import items, storage keep-alive | notifications (service), imports (service), infra/jobs, infra/catalog, infra/storage |
| `health` | `GET /health` (also the wake-up target) | — |

Side effects between modules use NestJS `EventEmitter2` events (e.g. `follow.requested` → notifications), so modules don't call each other in circles. `NotificationsListener` (SPEC 48) turns `follow.requested`, `follow.created` and `follow.accepted` into rows, and `follow.accepted`, `follow.request-declined` and `follow.request-cancelled` delete the `FOLLOW_REQUEST` row of the pair. A listener error is logged and never fails the write. A new `FOLLOW_REQUEST`, `NEW_FOLLOWER` or `FOLLOW_ACCEPTED` is skipped while an unread one with the same recipient, type and actor exists. `AdminManualBooksService.approve` emits `manual-book.approved` after the commit (SPEC 52), and the listener writes a `MANUAL_BOOK_APPROVED` row for the creator (`actorId` null, `{ workId, title }`); nothing is written when the creator account is gone. `ImportRunner` emits `import.finished` (`{ userId, importJobId }`) after the guarded `RUNNING` to `COMPLETED` update, so it is sent once, and the listener writes an `IMPORT_FINISHED` row for the user (`actorId` null, `{ importId }`); a `FAILED` job sends nothing (SPEC 55).

The catalog needs library data and the library needs the catalog (SPEC 20). `modules/library` therefore exports two modules: `LibraryStatusModule` (read only, depends on `reading`), which `catalog` imports, and `LibraryModule`, which imports `catalog`, `reading`, `annotations` and `reviews`. `reading` imports no feature module, so there is no cycle. A service that writes across modules opens one transaction and passes the transaction client (`infra/prisma/transaction.ts`) to the other module's service.

**One read exception (SPEC 22, widened by SPEC 24, SPEC 28, SPEC 29 and SPEC 44: `GET /v1/library/hidden` reads the same tables).** `LibraryListRepository` (`modules/library`) reads `Work`, `Edition`, `Author`, `WorkAuthor`, `Reading`, `Tag` and `UserBookTag` directly for `GET /v1/library`, `GET /v1/library/archived` and `GET /v1/library/{id}` and `GET /v1/home`, because filtering, sorting and paging happen in the database. It never writes, and every query is scoped to the session user. Writes still go through the owning module's service.

**A second read exception (SPEC 36).** `StatsRepository` (`modules/stats`) reads `ReadingSession`, `Reading`, `UserBook`, `Work`, `Edition`, `Author`, `WorkAuthor`, `Genre` and `WorkGenre` to aggregate stats. It never writes, and every query is scoped to the session user.

**A third read exception (SPEC 41).** `ProfilesRepository` (`modules/social`) reads `User`, `Follow`, `FollowRequest`, `UserBook`, `Work`, `Edition`, `Author`, `WorkAuthor`, `Reading`, `Review`, `Annotation` and `Note` for the profile routes. It never writes, and every query is filtered by the profile owner. It also reads `ProfileFavorite` for the header (SPEC 42). `GET /v1/search/users` (SPEC 44) reads `User` through the same repository, so it adds no exception. Access is decided in `ProfilesService` through `ProfileAccessPolicy` and `VisibilityResolver`; the tab queries leave out hidden and archived books and the highlight filter repeats the visibility chain, because paging happens in the database. The routes live in `ProfilesModule`, apart from `SocialModule`, so modules that only need the policies get no routes.

**A fifth read exception (SPEC 48).** `NotificationsRepository` (`modules/notifications`) reads the actor's `User` row (`id`, `username`, `name`, `image`) through the Prisma relation for `GET /v1/notifications`, so the list needs one query. It never writes it, and every query is scoped to the recipient.

**A sixth exception, the only one that writes (SPEC 51).** `AdminManualBooksRepository` (`modules/admin`) runs the manual book merge in one `$transaction` over `Work`, `UserBook`, `Reading`, `Annotation`, `Review`, `UserBookTag` and `ProfileFavorite`, because one transaction cannot span several modules' services. The merge plan (`domain/merge-plan.ts`) is pure and decides each user's outcome; the repository only applies it. Approve and reject are single conditional updates of `Work` (`WHERE reviewStatus = 'PENDING'`), which is also what serializes two admin actions at once. An Open Library target is saved first through `CatalogService.saveForLibrary`, outside the transaction.

**A fourth read exception (SPEC 45).** `ReviewsRepository` (`modules/reviews`) reads `User` and `UserBook` beside `Review` for `GET /v1/works/{ref}/reviews`, because the access filter and the page run in one query. It never writes, and every query is filtered by the work. `ReviewsService` resolves the ref through `CatalogService.findWorkForLibrary` and re-checks each row with `ProfileAccessPolicy.canShowOnWorkPage`.

### Infrastructure interfaces

```ts
interface CatalogProvider {
  searchWorks(query: string, page: number): Promise<WorkSearchResult[]>;
  getWork(olWorkKey: string): Promise<ExternalWork>;
  listEditions(olWorkKey: string, opts: { language?: string }): Promise<ExternalEdition[]>;
  getEditionByIsbn(isbn: string): Promise<ExternalEdition | null>;
  getAuthor(olAuthorKey: string): Promise<ExternalAuthor>;
}

interface BookEnrichmentProvider {
  findWork(olWorkKey: string, locale: Locale): Promise<WorkEnrichment | null>; // never throws
  listSeries(seriesId: string): Promise<EnrichedSeries | null>; // throws when the source fails
  findAuthor(olAuthorKey: string, locale: Locale): Promise<AuthorEnrichment | null>;
  findWorkYears(olWorkKeys: readonly string[]): Promise<Map<string, number>>;
}

interface JobQueue {
  enqueue<T>(name: JobName, data: T, opts?: { singletonKey?: string; startAfter?: Date; singletonSeconds?: number }): Promise<void>;
  work<T>(name: JobName, handler: (data: T) => Promise<void>): void;
}

interface EmailProvider { send(message: EmailMessage): Promise<void>; }
interface FileStorage { createUploadUrl(path: string, contentType: string): Promise<SignedUpload>; delete(path: string): Promise<void>; publicUrl(path: string): string; list(prefix: string, limit: number): Promise<string[]>; }
interface PushSender { send(subscription: PushSubscriptionData, payload: PushPayload): Promise<'sent' | 'gone'>; }
```

Implementations: `OpenLibraryProvider`, `WikimediaProvider`, `PgBossJobQueue`, `BrevoEmailProvider` (prod) / `SmtpEmailProvider` (Mailpit, local), `SupabaseFileStorage`. `PushSender` and `WebPushSender` are F1.5 and not built. Tests use in-memory fakes of each.

### Open Library integration

- Search: `search.json` (fields limited to what we display), in Open Library relevance order (SPEC 17 tried `sort=editions` and dropped it: it floods the top with loosely matching popular books). The one exception is a search by genre alone (SPEC 18): an exact subject match has no relevance to rank by, so it sorts by edition count. One result per work: near-duplicates of a page (same normalized title, without a leading article or a trailing edition word such as "illustrated", and the same first author; a variant with the same surname and first initial counts, SPEC 62) are merged, and merged groups with 1 edition are returned in `moreMatches` instead of `items` (SPEC 17). Merging is per provider page and nothing is persisted. `domain/noise.ts` judges each title (SPEC 62): non-books (colouring books, summaries, study guides, workbooks, analyses) are removed from search, author works and series, unless the query asks for them or the work is in the viewer's library; collections, box sets and omnibus volumes are merged apart and go to `moreMatches`. Open Library rejects a `q` under 3 characters (422), so a shorter query is sent as `title:<q>`.
- Genres: the S3 chips come from a fixed list of 23 in `packages/shared/src/genres.ts` (slug, English name, Open Library subject). A work's raw subjects map to chips by subject or name, case-insensitive, and unmapped subjects show no chip. The same list seeds the `Genre` table (`seedGenres`). Free-text subjects map by keyword (most specific genre first, at most 5 chips), with up to 2 raw subjects as a fallback, and the API keeps up to 30 subjects per work. Chips link to `/search?genre=<subject>` (SPEC 18).
- Series: Open Library has no series field, but its work subjects carry `series:<name>` tags. The work page derives `series` from them (id `ol:<name>`, position `null`, `series:` subjects removed from the genres). `GET /v1/series/ol:<name>` merges three first-page searches, because the tags are uneven: `subject:"series:<name>"` (trusted), the `series` field, and the series name in titles by the main author. The union keeps a text match only with the main author, at least 5 editions and a title that is not a bundle or a split book. Duplicates are merged, the 1-edition tail is dropped and the works are ordered by release year. Only the subject search can fail the request. UUID ids keep reading the local `Series` table (SPEC 18). A Wikidata series comes before the tags (second source, below).
- Original language: Open Library has no such field either. Each edition carries `isOriginalLanguage`, derived from the `translated_from` of the list (most frequent value), else the language of the oldest dated edition. The web picks the default edition from it (SPEC 18).
- Author works: `getAuthor` reads 3 pages (60 works) of `author_key:<key>` sorted by edition count, drops non-books and split books, moves collections and omnibus volumes to `moreWorks` (SPEC 62), merges duplicates and orders by release year (`typicalYear`, from the edition years, which ignores one stray early date, then `firstPublishYear`). Series from subjects use the same order (SPEC 18).
- Descriptions and bios: converted to plain text in the API. Open Library has no translation, so the page shows an edition blurb in the UI language when one exists (`EditionDto.description`), else the work description. A Wikipedia summary comes before both (second source, below).
- Editions: Open Library gives no popularity data, so `GET /v1/works/{ref}/editions` ranks provider editions by completeness (cover, ISBN, page count, publisher, year, language), keeping the provider order for ties (SPEC 18).
- Work: `/works/{key}.json`; editions: `/works/{key}/editions.json`; ISBN: `/isbn/{isbn}.json`; authors: `/authors/{key}.json`.
- Covers: use **cover-ID URLs** (`covers.openlibrary.org/b/id/{id}-M.jpg`), not ISBN-based cover lookups, which are rate-limited.
- All calls send `User-Agent: Verso/1.0 (<OPEN_LIBRARY_CONTACT>)`, time out at 8 s, and are cached in `ExternalCache` (search 1 day, works/editions/ISBN/authors 30 days). `OPEN_LIBRARY_CONTACT` is required in production; Wikimedia calls send it too, and an `example.com` value counts as unset (Wikimedia rejects it).
- The cache is fail-open: a cache read or write error is logged and the call goes to Open Library. Cached payloads are the mapped Verso types and are validated on read; an invalid one is a miss. Misses (ISBN not found) and errors are not cached.
- Errors are typed: `CatalogNotFoundError` (404 or malformed key) and `CatalogUnavailableError` (timeout, network, 429, 5xx, unexpected shape). The ISBN lookup returns `null` instead of throwing on 404. M3.3 maps both to problem+json codes.
- Search results skip docs whose key is not a work (`OL…W`), so a page can have fewer than 20 results and still not be the last. An empty page means there are no more results.
- Work references in the API are either a local UUID or `ol:OL123W`. Pages can render an Open Library work that isn't in our database yet; it is persisted (work + chosen edition + authors + mapped genres, never a series) only when a user adds it. Existing rows are never overwritten, and an edition whose ISBN-13 is already saved is stored without it (SPEC 20).
- Saved works: `GET /v1/works/{ref}` takes title, subtitle, description, year and authors from the local row (the second source may replace description and year), and cover, genres and series from the provider, with the local values as the fallback. A provider failure never fails that request. In search, author and series results, a row whose work (or a duplicate merged into it) is in the viewer's library takes the local work id as its `ref` (SPEC 20).

### Wikimedia enrichment


- SPEC 63, ADR-011: `BookEnrichmentProvider` (`WikimediaProvider`) completes `GET /v1/works/{ref}?locale=` for works with an Open Library key, matched by Wikidata P648 only. The Wikipedia summary in the locale replaces the description (`descriptionSource` carries the link), the Wikidata year replaces ours, and its genres are added only when ours give no chip (`domain/enrichment-merge.ts`). Calls run next to the Open Library one, share one 3 s budget, send the same `User-Agent` and never fail the request. Answers and misses are cached 30 days.
- Authors (SPEC 65): matched by P648 too. The Wikipedia summary replaces the biography (`bioSource`), a Wikimedia Commons photo replaces ours with a link to its file page (`photoSource`, P18), and birth and death years come from Wikidata. The author's works take Wikidata years from one batched query, which also sets their order. That query runs after the Open Library searches with its own 3 s limit, so it can add to the page time, on every load while Wikidata is down. Photos are not downloaded or proxied.
- Series (SPEC 64): a work with a Wikidata series (P179, number P1545) links to `wd:Q<n>` instead of the tag series. `GET /v1/series/wd:Q<n>` lists the members with an Open Library work id, one row per book, at most 100, numbered ones first and then by year (`domain/series-order.ts`), with titles, covers and authors from one Open Library `key:` search per 20 books. A member Open Library does not list is left out, and the noise rules apply. Unknown or empty series: 404; Wikidata down: 503 `CATALOG_UNAVAILABLE`. Without Wikidata data the tag series works as before.

---

## 8. API

REST, JSON, versioned under `/v1`. The contract is the Zod schemas of `packages/shared`; generating OpenAPI from them (`/docs` in development) is planned and not built.

**Not built yet:** push (F1.5).

The API uses the global prefix `/api`, so `/v1/home` below is served at `/api/v1/home` and Better Auth at `/api/auth/*`. The web rewrite maps `/api/:path*` → `${API_URL}/api/:path*` one to one. Only `/health` and `/internal/cron/tick` live outside the prefix.

Conventions:

- Errors use RFC 7807 `application/problem+json`: `{ type, title, status, detail, code }`, where `code` is a stable string (e.g. `USERNAME_TAKEN`) that the web maps to an i18n message. `BOOK_ARCHIVED` adds `userBookId` (SPEC 24).
- Lists use cursor pagination: `?cursor=&limit=` → `{ items, nextCursor }`.
- Every authenticated route uses `SessionGuard`; admin routes add `AdminGuard`. The profile reads use `OptionalSessionGuard`, which lets a visitor through (SPEC 41).
- Dates are ISO strings; ratings are 0–100 integers; percentages are basis points.

### Endpoints (F1)

**Auth (Better Auth, under `/api/auth`)**: sign-up/email, sign-in/email, sign-in/social (google), sign-out, get-session, verify-email, send-verification-email, request-password-reset, reset-password, change-email, change-password, list-accounts, link-social, unlink-account.

**Me and settings**

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/v1/me` | Current user, settings, onboarding state |
| PATCH | `/v1/me` | Name, username, bio, avatar (`avatarPath` after a signed upload, or `removeAvatar`; not both) |
| PATCH | `/v1/me/settings` | Rating style, progress style, locale, theme, time zone, privacy defaults. Reminder fields are rejected until P6 (F1.5) adds them |
| POST | `/v1/me/onboarding/complete` | Mark onboarding done |
| GET | `/v1/usernames/{username}/availability` | Live check |
| POST | `/v1/me/avatar/upload-url` | Signed upload URL (Supabase) |
| PUT | `/v1/me/favorites` | Four favorites (SPEC 42, `library` module): `{ workRefs }`, 0–4 distinct local work ids, the order is the position; replaces the whole list. 200 `{ favorites }` (`ProfileBook[]`). 422 `FAVORITE_NOT_IN_LIBRARY` for a work not in an active book of the caller or in a book hidden from the profile; 400 `VALIDATION_ERROR` for a repeat, more than four or a catalog ref; 401. Counts against `writes`. Two writes of one user are serialized by an advisory lock |
| GET / PUT | `/v1/me/goals/{year}` | Yearly goal. `PUT` landed with onboarding step 6 (M2.5). `GET` (M5.6, library module) answers `{ year, targetBooks \| null, finished }`: 200 with a null target when none is set, 400 `GOAL_YEAR_INVALID` for a year other than the current or next one |
| DELETE | `/v1/me` | Delete account (SPEC 59): body `{ username }`, the caller's own, case ignored. 204. Cascades every owned row, then removes the private manual works nobody else holds and the avatar and unused cover files (both best effort). Approved public works stay without a creator. 400 `USERNAME_MISMATCH` or `VALIDATION_ERROR`, 401. Counts against `writes` |
| POST | `/api/auth/change-email` | Better Auth (SPEC 59): a link to the current address, then one to the new address. A taken address answers the same and sends nothing |

**Catalog**

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/v1/search/books?q=&genre=` | Works, one per book, with edition count and the viewer's `libraryStatus` (`{ userBookId, status, readCount, editionRef }` or null; also on work, author and series reads); response is `{ items, moreMatches, nextCursor }`, where `moreMatches` is the folded 1-edition tail plus collections (SPEC 62); `genre` filters by subject (S3 genre chips). At least one of `q` and `genre` is required: `genre` alone searches the subject only, most editions first (SPEC 18) |
| GET | `/v1/search/users?q=&cursor=&limit=` | User search (SPEC 44, `social` module). `q` is trimmed, one leading `@` is removed, 2–200 characters, else 400 `VALIDATION_ERROR`. Matches by prefix, ignoring case, the username, the name or a later word of the name; `%`, `_` and `\` match themselves. Leaves out the caller, accounts without a username and accounts still onboarding. Order: exact username, username prefix, name match, then username and id. 200 `{ items, nextCursor, total }`, each item `{ id, username, name, image, profileVisibility }`; a private profile shows only the flag (the web draws the lock), never bio, email or counts. `limit` 1–60, default 24; the cursor is an opaque offset (400 `INVALID_CURSOR` when malformed). Counts against the `search` bucket; 401 without a session |
| GET | `/v1/works/{ref}?locale=` | Work page data; `locale` is `en` (default) or `es`, anything else 400 `VALIDATION_ERROR` |
| GET | `/v1/works/{ref}/editions?language=` | Edition selector |
| GET | `/v1/works/{ref}/reviews?cursor=&limit=` | Public reviews of a work (SPEC 45, `reviews` module), newest first. 200 `{ items, nextCursor }`, each item `{ id, author: { username, name, image }, rating, body, containsSpoilers, createdAt, updatedAt }`; `rating` is the author's 0–100 or null; `containsSpoilers` is true when a public review never answered. A review shows only when `ProfileAccessPolicy.canShowOnWorkPage` is true (review PUBLIC, book neither hidden nor archived, author profile PUBLIC); follower status gives no exception. `limit` 1–30, default 10; the cursor is opaque (400 `INVALID_CURSOR` when malformed). A work nobody saved answers an empty page and persists nothing; invalid ref 400 `INVALID_REF`, unknown or unviewable local work 404 `CATALOG_NOT_FOUND`; 401 without a session |
| GET | `/v1/authors/{ref}?locale=` | Author page (`locale` as on works, SPEC 65) with `works`, and `moreWorks`: collections and omnibus volumes (SPEC 62) |
| GET | `/v1/series/{id}` | Series page. `id` is a UUID (local series), `ol:<name>` (derived from Open Library subjects) or `wd:Q<n>` (Wikidata, SPEC 64) |
| GET | `/v1/isbn/{isbn}` | Barcode scan → work ref |
| POST | `/v1/books/manual` | Create a manual book (SPEC 50, `ManualBookService` in the `catalog` module). Body `{ title, authors[1-10], pageCount?, isbn?, publisher?, year?, language?, description?, genres? (slugs of the fixed list, max 5), series? { name, position? }, coverPath? }`. One transaction creates a `Work` (`source` MANUAL, `catalogStatus` PRIVATE, `reviewStatus` PENDING, `createdById` the caller), one `Edition` (`format` OTHER), a new `Author` row per name and a new `Series` row for a series name (no matching by name). A valid ISBN-10 is stored with its ISBN-13. 201 `{ workRef, editionRef }` (bare UUIDs). 400 `VALIDATION_ERROR` or `INVALID_ISBN`; 403 `FORBIDDEN` for a `coverPath` that is not under `covers/{callerId}/`; 409 `MANUAL_ISBN_TAKEN`; 401 without a session. The creator reads and adds it (`canView`); everyone else gets 404 `CATALOG_NOT_FOUND`, and search never lists it. `writes` bucket |
| POST | `/v1/books/manual/cover-upload-url` | Signed cover upload (SPEC 50). Body `{ contentType (image/jpeg, image/png or image/webp), size (up to 2 MiB) }`. 200 `{ path, uploadUrl, token }` with `path` `covers/{userId}/{uuid}.{jpg|png|webp}`; 503 `STORAGE_UNAVAILABLE` when storage is not configured. `writes` bucket |

**Library, reading, annotations, reviews**

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/v1/home` | Aggregated Home payload for S1 (SPEC 29): 200 `{ displayName, timeOfDay, line, libraryTotal, reading, streak, goal, month, highlights, wantToRead }`. `highlights`: the 3 newest highlights of non-archived books (SPEC 35). `timeOfDay` (MORNING 05:00–11:59, AFTERNOON 12:00–17:59, EVENING otherwise) and `line` (STREAK after a session today, else PAGES_LEFT for the book closest to its end, else NOT_LOGGED_TODAY; null for an empty library) follow the user's time zone. `reading`: books being read, newest activity first, at most 20, with `progress`, `rating`, `readCount`, `isReread`. `goal`: `{ year, target, finished }`, finished readings dated in the year, rereads and archived books included. `month`: pages read, books finished and `avgPagesPerDay` (pages / days of the month with a session, as Stats). `wantToRead`: 12 newest covers plus `total`. Archived books are out of the lists. 401 without a session. No rate limit bucket |
| GET | `/v1/library?status=&tags=&sort=&cursor=&limit=` | Library list of the session user, without archived books. `tags` is comma-separated tag ids and matches any of them; `sort` is `added` (default), `title`, `author`, `rating`, `progress` or `finished`, each with a fixed direction; `limit` 1–60, default 24. 200 `{ items, nextCursor, counts, total, tags }`: `counts` per status plus `ALL` follow the tag filter, `total` ignores both filters, `tags` are all of the user's. 400 `VALIDATION_ERROR` or `INVALID_CURSOR`. No rate limit bucket (SPEC 22) |
| POST | `/v1/library` | Add `{ workRef, editionRef?, status, startedOn?, finishedOn? }`; dates only with `READ` and not after today in the user's time zone. Without `editionRef`: original language, else the user's language, else the first ranked edition. 201 `{ userBookId, workRef, status, readCount, editionRef }`; 409 `BOOK_ALREADY_IN_LIBRARY`, or 409 `BOOK_ARCHIVED` with `userBookId` for an archived book (SPEC 24), 422 `NO_EDITION_AVAILABLE` or `EDITION_NOT_IN_WORK`, 400 `READING_DATE_IN_FUTURE` (SPEC 20) |
| GET | `/v1/library/{id}` | Book detail for S8: 200 `{ userBookId, workRef, title, authors: [{ ref, name }], status, readCount, editionRef, rating, hiddenFromProfile, annotationVisibility, edition: { ref, language, publisher, year, pageCount, coverUrl }, progress, tags }`; `progress` as in the list, only while Reading. 404 `NOT_FOUND` for a missing, foreign or archived book, 400 `VALIDATION_ERROR` for an id that is not a UUID. No rate limit bucket (SPEC 28) |
| PATCH | `/v1/library/{id}` | `{ status?, editionRef?, progressStyle?, rating?, hiddenFromProfile?, annotationVisibility? }`, at least one (SPEC 21, M4.4b, SPEC 27, SPEC 28, SPEC 33). `rating` is an integer 0–100, or `null` to clear it; a first number needs a finished or abandoned reading (422 `RATING_NOT_ALLOWED`), an existing rating can always change, `null` clears it in any status, and nothing else is written (400 `VALIDATION_ERROR` outside 0–100 or for a fraction). `progressStyle` (`PAGES` or `PERCENT`) saves the Log progress toggle for this book in `UserBook.progressStyle`, in any status, and never touches `User.progressStyle`; `hiddenFromProfile` (boolean) and `annotationVisibility` (`INHERIT`, `PUBLIC`, `PRIVATE`) save the book's privacy in any status; annotations and notes are not rewritten (SPEC 33). Counts against `writes`. A new `editionRef` must be an edition of the book's work (422 `EDITION_NOT_IN_WORK`, 503 `CATALOG_UNAVAILABLE`); its catalog rows are saved as in an add, and the progress of its readings is converted (SPEC 26). 200 `{ userBookId, status, readCount, editionRef }`; the current status writes nothing. 404 `NOT_FOUND` for a missing, foreign or archived book. The `UserBook` row is locked while the change runs |
| POST | `/v1/library/{id}/finish` · `/reread` · `/abandon` · `/resume` · `/start-over` | Lifecycle actions, no body. Same 200 and 404 as `PATCH`; 409 `INVALID_TRANSITION` from a status that does not allow the action. Same `UserBook` row lock (SPEC 21) |
| GET | `/v1/library/archived?cursor=&limit=` | Archived books of the session user, newest `archivedAt` first; `limit` 1–60, default 24. 200 `{ items, nextCursor }`, each item `{ userBookId, workRef, title, authors, coverUrl, archivedAt }`. 400 `VALIDATION_ERROR` or `INVALID_CURSOR`. No rate limit bucket (SPEC 24) |
| GET | `/v1/library/hidden?cursor=&limit=` | The caller's active books hidden from the profile (SPEC 44), newest `addedAt` first; `limit` 1–60, default 24. 200 `{ items, nextCursor }`, each item `{ userBookId, workRef, title, authors, coverUrl }`. Archived books are left out. 400 `VALIDATION_ERROR` or `INVALID_CURSOR`, 401. No rate limit bucket. A book is shown again with `PATCH /v1/library/{id}` and `{ hiddenFromProfile: false }` |
| POST | `/v1/library/{id}/archive` · `/restore` | Archive and restore, no body. Same 200 as `PATCH`. A book already in that state writes nothing; archive keeps the first date and restore only clears it. 404 `NOT_FOUND` for a missing or foreign book. Counts against `writes`. The `UserBook` row is locked (SPEC 24) |
| DELETE | `/v1/library/{id}` | Delete permanently, archived or not: 204. Removes the book, its readings, sessions, annotations, notes, review and tag links, and keeps tags and catalog rows. 404 `NOT_FOUND` for a missing or foreign book. Counts against `writes`. The `UserBook` row is locked (SPEC 24) |
| PUT | `/v1/library/{id}/tags` | `{ tagIds }`, the full new set (at most 50, `[]` removes all). 200 `{ userBookId, tags }`, tags by name. 404 `NOT_FOUND` for a missing, foreign or archived book; 422 `TAG_NOT_FOUND` for an unknown or foreign tag, with nothing written; 400 `VALIDATION_ERROR`. Counts against the `writes` bucket (429 `RATE_LIMITED`). The `UserBook` row is locked while the change runs (SPEC 23) |
| GET / POST | `/v1/tags` | `GET`: 200 `{ items }`, every tag of the user by name with `bookCount` (archived books included). No cursor, as an exception to the list convention: a user has at most 50 tags. `POST` `{ name, color }`: 201 with the tag. The name is trimmed, inner spaces collapsed, 1–30 characters, unique ignoring case. 409 `TAG_NAME_TAKEN` or `TAG_LIMIT_REACHED`; 400 `VALIDATION_ERROR`. `GET` has no rate limit bucket, `POST` counts against `writes` (429 `RATE_LIMITED`) (SPEC 23) |
| PATCH / DELETE | `/v1/tags/{id}` | `PATCH` `{ name?, color? }`, at least one: 200 with the tag, 409 `TAG_NAME_TAKEN`. `DELETE`: 204, removes the tag and its links and keeps the books. Both 404 `NOT_FOUND` for a missing or foreign tag and 400 `VALIDATION_ERROR`, and count against `writes` (429 `RATE_LIMITED`) |
| GET | `/v1/library/{id}/readings` | Reading history: 200 `{ items }`, every reading `{ id, number, state, startedOn, finishedOn, currentPage, percentBp }`, highest `number` first, no cursor. 404 `NOT_FOUND` for a missing, foreign or archived book. No rate limit bucket (SPEC 28) |
| PATCH | `/v1/readings/{id}` | `{ startedOn?, finishedOn? }`, at least one; `null` clears a date. 200 with the reading. 400 `READING_DATE_IN_FUTURE` (after today in the user's time zone) or `READING_DATES_ORDER` (finish before start, checked against the stored date not sent); 422 `FINISHED_DATE_NOT_ALLOWED` (a finish date on a reading that is not `FINISHED`); 400 `VALIDATION_ERROR`; 404 `NOT_FOUND` for a missing reading or one of a foreign or archived book. Counts against `writes`. The `UserBook` row is locked (SPEC 28) |
| GET / POST | `/v1/library/{id}/sessions` | `GET ?cursor=&limit=`: sessions of every reading of the book, newest `localDate` first, `limit` 1–60, default 30; 200 `{ items, nextCursor }`; 400 `VALIDATION_ERROR` or `INVALID_CURSOR`; no rate limit bucket. `POST` `{ localDate?, page? or percentBp? }` (exactly one of page and percentBp; the date defaults to today in the user's time zone and is never after it, 400 `READING_DATE_IN_FUTURE`): logs the new position on the open reading. 201 `{ session, reading, suggestFinish, streak }`. 409 `NO_OPEN_READING`, 422 `PAGE_COUNT_UNKNOWN` or `PROGRESS_OUT_OF_RANGE`. Counts against `writes`. 404 `NOT_FOUND` for a missing, foreign or archived book. The reading follows the session with the latest date. The `UserBook` row is locked (SPEC 26) |
| PATCH / DELETE | `/v1/sessions/{id}` | `PATCH` `{ localDate?, page? or percentBp? }`, at least one: 200 as the `POST`. `DELETE`: 204. Both recompute the reading's sessions, 404 `NOT_FOUND` for a missing, foreign or archived-book session, and count against `writes`. A `FINISHED` or `ABANDONED` reading's progress is not changed by its sessions (SPEC 26) |
| GET / POST | `/v1/library/{id}/annotations` | `GET ?cursor=&limit=`: highlights and bookmarks by position with all their notes, `limit` 1–60, default 30; 200 `{ items, nextCursor }`; 400 `VALIDATION_ERROR` or `INVALID_CURSOR`; no rate limit bucket. `POST` `{ type, text?, page? or percentBp?, visibility? }`: 201 with the annotation. `text` (1–5,000) is for highlights only. 422 `PAGE_COUNT_UNKNOWN` or `PROGRESS_OUT_OF_RANGE`. Each item and note carries `visibility`, `effective` and `inherited`. 404 `NOT_FOUND` for a missing, foreign or archived book. 422 `ANNOTATION_NOT_ALLOWED` for a book without readings. Writes count against `writes` and lock the `UserBook` row. Changing the edition keeps `percentBp` and recomputes `page` (SPEC 32) |
| PATCH / DELETE | `/v1/annotations/{id}` | `PATCH` `{ text?, page? or percentBp?, visibility? }`: 200 with the annotation; 422 `ANNOTATION_TEXT_NOT_ALLOWED` for text on a bookmark. `DELETE`: 204, notes included. 404 `NOT_FOUND` (SPEC 32) |
| POST | `/v1/annotations/{id}/notes` | `{ body, visibility? }`, 1–20,000 characters: 201 with the annotation. 404 `NOT_FOUND`, 422 `ANNOTATION_NOT_ALLOWED` for a book without readings (SPEC 32) |
| PATCH / DELETE | `/v1/notes/{id}` | `PATCH` `{ body?, visibility? }`: 200 with the annotation. `DELETE`: 204. 404 `NOT_FOUND` (SPEC 32) |
| GET / PUT / DELETE | `/v1/library/{id}/review` | `GET`: 200 `{ review }`, `null` without one; no rate limit bucket. `PUT` `{ body, visibility, containsSpoilers }`: creates or replaces, 200 `{ review }`; `body` 1–20,000 characters; `containsSpoilers` is a boolean or `null`, and a boolean when `PUBLIC`. `DELETE`: 204, 404 without a review. A new review needs a finished or abandoned reading (422 `REVIEW_NOT_ALLOWED`); an existing one can always be replaced or deleted. 401 without a session; 404 `NOT_FOUND` for a missing, foreign or archived book; 400 `VALIDATION_ERROR`. Writes count against `writes` and lock the `UserBook` row (SPEC 34) |

**Stats** (SPEC 36)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/v1/me/stats?from=&to=` | Both dates (included) or neither, which is all time. 200 `{ from, to, totals, goal, months, booksPerYear, genres, authors, records }` (`statsResponseSchema`); `goal` only for one calendar year, `booksPerYear` only for all time. 400 `VALIDATION_ERROR`, 401. No rate limit bucket. Cached 10 minutes |
| GET | `/v1/me/stats/calendar?year=` | 200 `{ year, days: [{ date, pages }] }`, the days with a session. Same errors and cache |
| GET | `/v1/me/stats/books?genre=\|author=` | Plus the `from`/`to` of `/v1/me/stats`; exactly one of `genre` (slug) and `author` (id). 200 `{ items: [{ userBookId, title, authors, coverUrl, finishedOn, reads }] }`, one row per book, latest finish first; `userBookId` is null for an archived book. Same errors; not cached (SPEC 38) |

**Profiles and social**

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/v1/users/{username}` | Profile header, open to visitors: 200 `{ username, name, image, bio, profileVisibility, followerCount, followingCount, booksReadThisYear, relationship, canViewContent, favorites }`; `relationship` is `SELF`, `FOLLOWING`, `REQUESTED` or `NONE`; `bio` is null and `favorites` empty when the content is closed. `favorites`: up to four `{ workRef, title, authors, coverUrl }` in position order, only books still in the library and neither hidden nor archived (SPEC 42). `booksReadThisYear` counts finished readings dated in the owner's current year, hidden and archived books included. 404 `NOT_FOUND` for an unknown username or an account still onboarding. No rate limit bucket (SPEC 41) |
| GET | `/v1/users/{username}/library?status=` · `/reviews` · `/highlights` | Profile tabs, `?cursor=&limit=` (1–60, default 24), newest first. Library: `{ items, nextCursor, counts }`; reviews and highlights: `{ items, nextCursor }`. Every viewer, the owner included, sees the same: no hidden or archived books, only `PUBLIC` reviews, highlights and notes. 403 `FORBIDDEN` on a private profile for anyone but the owner and approved followers, 404 as the header, 400 `VALIDATION_ERROR` or `INVALID_CURSOR` (SPEC 41) |
| GET | `/v1/users/{username}/followers` · `/following` | Lists (SPEC 43, `ProfilesModule`). Session needed (401). Same access as the profile content: owner, anyone on a public profile, approved followers on a private one, else 403. `?cursor=&limit=` (1–60, default 24), newest first, 200 `{ items: [{ id, username, name, image }], nextCursor }`; a malformed cursor is 400 `INVALID_CURSOR`. Accounts still onboarding are neither listed nor counted. |
| POST / DELETE | `/v1/users/{username}/follow` | Follow or request; unfollow or cancel request (SPEC 42, `ProfilesModule`). `POST` follows a public profile or requests a private one through `FollowPolicy`; a repeat writes nothing. 200 `{ relationship }` (`FOLLOWING`, `REQUESTED` or, for `DELETE`, `NONE`); `DELETE` with nothing to remove is the same 200. 400 `CANNOT_FOLLOW_SELF`, 404 `NOT_FOUND` (unknown username or onboarding not done), 401. Both count against `writes`. Events after the commit and only for a created row: `follow.created` `{ followerId, followingId }` and `follow.requested` `{ requesterId, targetId, requestId }`; `DELETE` with a pending request that went also emits `follow.request-cancelled` `{ requesterId, targetId }`. `NotificationsListener` listens (SPEC 48) |
| GET | `/v1/me/follow-requests` | Pending requests to the caller (SPEC 43): 200 `{ items: [{ id, username, name, image, requestId, createdAt }] }`, newest first, not paged. |
| POST | `/v1/me/follow-requests/{id}/accept` · `/decline` | Respond (SPEC 43). 204. Accept creates the `Follow` and deletes the request in one transaction and emits `follow.accepted`; decline deletes it and emits `follow.request-declined` `{ requesterId, targetId }`. A missing request, a repeat call or a request to someone else is 404 `NOT_FOUND`. |
| DELETE | `/v1/me/followers/{userId}` | Remove follower (SPEC 43). 204, also when there is no such follower; emits `follow.removed` when a row went. Removing yourself is 400 `CANNOT_FOLLOW_SELF`. No blocking. |

**Notifications** (SPEC 48, `notifications` module; every route needs a session, 401 otherwise, and is scoped to the caller):

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/v1/notifications?cursor=&limit=` | Newest first, read and unread together. `limit` 1–50, default 20; the cursor is opaque (400 `INVALID_CURSOR` when malformed). 200 `{ items: [{ id, type, actor: { id, username, name, image } \| null, data, readAt, createdAt }], nextCursor }`. No rate limit bucket |
| GET | `/v1/notifications/unread-count` | 200 `{ count }`. No rate limit bucket |
| POST | `/v1/notifications/read-all` | Marks the caller's unread rows read. 204, also when none. Counts against `writes` |
| POST | `/v1/notifications/{id}/read` | 204, also when already read. A missing id or another user's id is 404 `NOT_FOUND`. Counts against `writes` |

Push (F1.5, P5): `POST /v1/push/subscriptions` · `DELETE /v1/push/subscriptions`

**Import and export**

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/v1/imports/goodreads` | Upload CSV (multipart, max 5 MB) → job with detected shelves |
| PUT | `/v1/imports/{id}/mapping` | Confirm shelf mapping (a `TAG` target may carry a `color`) → job QUEUED |
| GET | `/v1/imports/latest` | `{ job }`: the user's newest job or null (SPEC 56). The UI polls it every 3 s while the job is `QUEUED` or `RUNNING` |
| GET | `/v1/imports/{id}` | Status and counters; `reviewExpired` when a finished job has no items left |
| GET | `/v1/imports/{id}/items?status=NEEDS_REVIEW&cursor=&limit=` | Review list, 20 by default, in row order |
| POST | `/v1/imports/{id}/items/{itemId}/resolve` | `{ action: 'PICK', workRef }` or `{ action: 'MANUAL' }` (a private pending manual book from the row). `COMPLETED` jobs only; the item is claimed first, so one book is added once |
| GET | `/v1/me/export?format=csv\|json` | Download the library (SPEC 57, `exports` module). 200 as an attachment `verso-library-YYYY-MM-DD.csv` or `.json` (date in the user's time zone), archived and hidden books included, no internal ids. CSV: one row per book with Goodreads column names plus `Verso Rating`, `Spoiler`, `Review Visibility`, `Archived` and `Hidden`; Verso's import reads it; a text cell that would be a formula gets a leading `'`. JSON (`libraryExportSchema`) also has readings, sessions, highlights, bookmarks, notes, goals, favorites and tags. 400 `VALIDATION_ERROR`, 401, 429 (`export` bucket) |

**Built (SPEC 54, SPEC 56):** the import routes above. All need a session, are scoped to the owner and answer 404 `IMPORT_NOT_FOUND` for another user's id (a non-UUID id is 400). The upload is multipart, field `file`, at most 5 MB (413 `IMPORT_FILE_TOO_LARGE`) and 5000 parsed rows (400 `IMPORT_TOO_MANY_ROWS`); a CSV with missing required columns or no rows is 400 `IMPORT_FILE_INVALID`. It answers 201 with the job `{ id, source, status, totalRows, processedRows, importedCount, needsReviewCount, skippedCount, error, finishedAt, createdAt, reviewExpired, shelves: [{ key, name, count, exclusive, target }] }`. A user has one open job: a new upload replaces an `AWAITING_MAPPING` job and is 409 `IMPORT_IN_PROGRESS` while one is `QUEUED` or `RUNNING`. `PUT mapping` takes `{ mapping: { [shelfKey]: { kind: 'STATUS', status } | { kind: 'TAG', color? } } }` with exactly the detected keys (400 `IMPORT_MAPPING_INVALID` otherwise), sets the job `QUEUED` and is 409 `IMPORT_NOT_AWAITING_MAPPING` for any other status. After the `QUEUED` update commits, `PUT mapping` enqueues `import.goodreads` (SPEC 55); a failed enqueue is logged, the call still answers 200 and the next cron tick starts the job. POST and PUT count against `writes`. `resolve` answers 200 `{ outcome: 'ADDED' | 'ALREADY_IN_LIBRARY', job }`, 404 `IMPORT_ITEM_NOT_FOUND`, 409 `IMPORT_NOT_FINISHED` and 409 `IMPORT_ITEM_ALREADY_RESOLVED`; a failure after the claim puts the row back in the list (SPEC 56).

**Admin** (SPEC 51, `SessionGuard` + `AdminGuard`: 401 without a session, 403 for a normal user): `GET /v1/admin/manual-books?status=PENDING|REJECTED` (default `PENDING`; 200 `{ items }`, oldest first, at most 100, each `{ workRef, title, authors, coverUrl, creator, createdAt, userCount }`; 400 for any other status) · `GET /v1/admin/manual-books/{workId}` (detail; 404 `CATALOG_NOT_FOUND` unless a manual work in review) · `POST .../{workId}/approve` (204; `catalogStatus` PUBLIC, `reviewStatus` APPROVED) · `POST .../{workId}/reject` (204; `reviewStatus` REJECTED, stays private) · `POST .../{workId}/merge` `{ targetWorkRef, targetEditionRef? }` (200 `{ targetWorkRef, movedUsers }`). Only a `PENDING` book can be decided: otherwise 409 `REVIEW_NOT_PENDING`. A merge target must be a public work other than the source (an `ol:` ref is saved first): otherwise 409 `MERGE_TARGET_INVALID`. A user who held the source moves it to the target; a user who held both keeps the target `UserBook` and gains the source readings (renumbered, one open reading kept), annotations, review (only if the target has none), missing tags and favorite. The three POSTs count against `writes`.

**Internal**: `POST /internal/cron/tick` (header `x-cron-secret`) · `GET /health`.

---

## 9. Background jobs (pg-boss)

| Job | Trigger | What it does |
| --- | --- | --- |
| `import.goodreads` | Mapping confirmed | Processes rows in batches of 20; per row: ISBN13 → ISBN10 → title + author search; creates UserBook, Reading(s), rating, review, tags; marks NEEDS_REVIEW when no confident match; throttled to ~1 Open Library request/second; updates counters; notifies on completion |
| `push.send` (F1.5, not built) | Notification created (user has subscriptions) | Sends Web Push; deletes subscriptions that return 404/410 |
| `reminders.daily` (F1.5, not built) | Cron tick (hourly) | For users with `reminderEnabled` whose local `reminderTime` falls in the past hour and no session today: enqueue `push.send` |
| `maintenance.cleanup` | Cron tick (daily) | Delete expired `ExternalCache`, notifications older than 90 days; list the Supabase bucket (keep-alive). The tick enqueues it every hour with `singletonSeconds: 86400`, so it runs once per day. Steps are independent; the job fails after all ran if one failed. Deletes the items of import jobs `COMPLETED` or `FAILED` more than 30 days ago; the job and its counters stay (SPEC 56) |

Auth emails are not a job: `AuthEmailService` sends them through `EmailProvider` without awaiting and retries a failed send 3 times (after 1, 4 and 16 s); the last failure is logged. Retries live in memory, so a restart drops them and the reader asks for a new link.

**Import job (SPEC 55).** Payload `{ importJobId }`, `singletonKey` `import:<id>`. `ImportRunner` claims the job with one atomic update (`QUEUED`, or `RUNNING` with no heartbeat for 5 minutes), then reads the next 20 `PENDING` items until none is left. Per row, in one transaction: item result, counters and `heartbeatAt`; so a restart continues from the first `PENDING` item. Matching: ISBN13, then ISBN10 (a hit is always accepted), then a strict title and author search. `LibraryImportService` writes the `UserBook`, readings, rating, private review and tags (new tags take the shelf color, `SLATE` by default); a book already in the library is `SKIPPED`. Open Library failures are tried 3 times, 5 s apart, then the row is `NEEDS_REVIEW` (`PROVIDER_UNAVAILABLE`); any other row error is `IMPORT_ERROR`; the job is `FAILED` only for a missing mapping or user. The worker waits `IMPORT_ROW_INTERVAL_MS` (default 1000) between rows. The job finishes with one guarded `RUNNING` to `COMPLETED` update, which emits `import.finished`. `ImportsTickTask` enqueues every `QUEUED` or `RUNNING` import with no heartbeat (or, before the first claim, no update) in 5 minutes. pg-boss gives a worker one job per polling interval, so with many imports queued a job can wait 10 s per job ahead of it.

pg-boss settings: polling interval 10 s (keeps Neon compute low), retry limit 3, `singletonKey` for per-user jobs to avoid duplicates. Long jobs are idempotent and resumable: an import continues from `processedRows` if the API sleeps mid-job; the next tick re-enqueues RUNNING imports with no heartbeat in 5 minutes.

The tick (`POST /internal/cron/tick`) runs a registry of `TickTask` providers (`TICK_TASKS` in `modules/cron`), holds `maintenance.cleanup` (M9.3) and `import.goodreads` (M11.3) today; `reminders.daily` (P6) will register its own. A task that throws is reported `failed` and does not stop the others; the call still answers 200. Queues are created on first use with the `short` policy, so two jobs with the same `singletonKey` never wait side by side; a job with no key gets a random one. `singletonSeconds` throttles a keyed job to one per time slot whatever its state, which is how a daily job is gated behind an hourly tick.

---

## 10. Security

- **Sessions:** Better Auth database sessions in an `HttpOnly; Secure; SameSite=Lax` cookie on the web origin; Better Auth's origin checks for CSRF on state-changing auth routes; our API also checks `Origin` against `WEB_ORIGIN`: a global `OriginGuard` answers 403 `ORIGIN_NOT_ALLOWED` to any request under `/api` other than GET, HEAD or OPTIONS whose `Origin` is missing or different. `/api/auth/*` keeps the Better Auth check, and routes outside `/api` are not affected.
- **Passwords:** Better Auth hashing (scrypt); minimum 8 characters; email verification required before social features; reset links expire in 1 hour.
- **Authorization:** every service method that reads another user's data goes through `ProfileAccessPolicy` / `VisibilityResolver`; ownership checks on every mutation (`userBook.userId === currentUser.id`). Integration tests cover each access rule. The profile reads (`GET /v1/users/{username}*`) are open to visitors through `OptionalSessionGuard`: a missing or invalid session is an anonymous viewer, who reads public profiles only (SPEC 41).
- **Rate limiting:** auth routes (`/api/auth/*`) use Better Auth's built-in rate limiter (in-memory, single instance): 10 per 60 s per IP per path, `get-session` exempt, switch and max through `AUTH_RATE_LIMIT_ENABLED` / `AUTH_RATE_LIMIT_MAX`. `/v1` limits use `@nestjs/throttler`, counted per user (`UserThrottlerGuard`, after `SessionGuard`), 60 s window, 429 problem+json `RATE_LIMITED` with `Retry-After`: search 60/min, catalog reads (works, editions, authors, series, ISBN) 120/min, writes (any non-GET without its own bucket) 120/min, username availability 30/min, avatar upload URL 10/min, library export 10/min (SPEC 57). Other plain reads are unlimited. A controller opts in with `@UseGuards(SessionGuard, UserThrottlerGuard)` and moves a route to a bucket with `@RateLimit(...)` (`common/rate-limit`). Counters are in-memory (single instance).
- **Input:** Zod validation on every body, query and param; CSV size and row limits (5 MB, 5,000 rows).
- **Uploads:** signed upload URLs with path scoped to the user (`avatars/{userId}/…`, `covers/{userId}/…`), images only, max 2 MB; the web compresses to WebP before upload.
- **Headers:** `helmet` on the API. The web sends a CSP and the usual security headers from `next.config` (`lib/security-headers.ts`): images from Open Library (and archive.org, where its covers redirect), Supabase, Google photos and Wikimedia Commons (author photos, SPEC 65); uploads to Supabase. The CSP has no nonces, so inline scripts are allowed. A new external host must be added there.
- **Secrets:** environment variables only; `.env.example` documents them; nothing secret in the repo (it's public).
- **Cron endpoint:** shared secret header, constant-time comparison.

---

## 11. Web app details

- **Design tokens:** `styles/tokens.css` defines the palette, type scale, radii and shadows from DESIGN.md for light and dark (`[data-theme]` via next-themes, default `system`). Tailwind reads the CSS variables. Components never use raw hex values.
- **Fonts:** Cormorant Garamond (display) and Inter (UI) through `next/font` (self-hosted at build, no runtime requests).
- **i18n:** next-intl without locale prefixes in URLs; locale comes from the user setting, else `Accept-Language`, else English. Catalogs live in `packages/i18n` so emails and push use the same strings. No hardcoded UI strings.
- **Forms:** react-hook-form + the same Zod schemas as the API.
- **Charts:** Recharts, styled with tokens (wine, tobacco, brass).
- **Barcode (F1.5):** `@zxing/browser` from the camera stream; falls back to manual ISBN entry.
- **PWA (F1.5):** `manifest.ts` (standalone, theme color wine, monogram icons); Serwist service worker: precache app shell, network-first with cache fallback for `GET /api/v1/*` read endpoints, push and `notificationclick` handlers. iOS gets push only when installed; Settings detects `display-mode: standalone`.
- **Open Graph:** `u/[username]/opengraph-image.tsx` renders a cover-style card (name, @username, books this year, up to four favorite covers) for shared profile links; a private or unknown profile gets name and @username only, or the wordmark. Covers are fetched on the server with a 3 s limit and inlined; a failure draws a plain tile. The card paints with the hex values of `features/profile/og-colors.ts`, the one allowed raw hex, mirrored from the light tokens and checked by a unit test (SPEC 46).
- **Public profile (SPEC 46):** `/u/{username}` is outside `(app)`. The server asks `GET /api/v1/users/{username}` as a visitor (no cookies, 4 s timeout, `API_URL`), renders the header and favorites, builds `generateMetadata` and answers 404 for an unknown username. The client keeps that answer as stale initial data and asks again with the session. `ProfileFrame` shows a slim visitor bar (wordmark, Sign in, Sign up) until a session exists, then the app shell and onboarding gate. `NEXT_PUBLIC_WEB_URL` (optional) sets the origin of absolute preview URLs; the sign-in page honors `?next=` for in-app paths only (`safeNextPath`).

---

## 12. Testing strategy

| Level | Tool | Scope | Runs |
| --- | --- | --- | --- |
| Unit | Vitest | Domain classes and shared helpers; target ≥ 90% line coverage on `domain/` and `packages/shared` | Every PR |
| Integration (API) | Vitest + Supertest + real Postgres | Services, repositories, guards and access rules through HTTP, using fakes for `CatalogProvider`, `EmailProvider`, `FileStorage`, `JobQueue` | Every PR (Postgres service container) |
| Component | Vitest + Testing Library | RatingInput, ProgressBar and the screens under `features/` | Every PR |
| End to end | Playwright | Critical journeys against the full local stack with Open Library mocked from fixtures (`apps/e2e`) | Locally the affected files (the whole suite only for cross-cutting changes); in CI the whole suite on the production build (`E2E_PROD=1`) |

E2E journeys: sign up → onboarding → add book → log progress → finish → rate and review · private profile → follow request → accept → content visible · Goodreads import of a 10-row fixture CSV · change edition mid-reading converts progress · archive and restore. The suite also covers the other screens, mobile layouts (`*.mobile.spec.ts`) and axe scans (`a11y.spec.ts`).

---

## 13. Environments and configuration

| Variable | App | Notes |
| --- | --- | --- |
| `DATABASE_URL` | api | Neon pooled connection (Prisma queries) |
| `DIRECT_DATABASE_URL` | api | Neon direct connection (migrations, pg-boss) |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | api | `BETTER_AUTH_URL` = web origin (cookies and redirects go through the proxy) |
| `AUTH_RATE_LIMIT_ENABLED`, `AUTH_RATE_LIMIT_MAX` | api | Auth rate limiter switch (default `true`) and max per 60 s per IP per path (default `10`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | api | Google Cloud OAuth (free); redirect URI `https://<web>/api/auth/callback/google` |
| `WEB_ORIGIN` | api | Allowed origin |
| `PROXY_SECRET` | api + web | The same random value in both, production only. `apps/web/src/proxy.ts` sends it on `/api/*`; with it the API trusts `x-vercel-forwarded-for` as the client address for the auth rate limit, else `cf-connecting-ip` (SPEC 66) |
| `BREVO_API_KEY`, `EMAIL_FROM` | api | Verified single sender |
| `SMTP_URL` | api | Local only (Mailpit) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET` | api | Server only, never in the web bundle |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | api (+ public key in web) | F1.5, not read yet. Generated once with `web-push generate-vapid-keys` |
| `NODE_ENV`, `PORT` | api | `production` turns on the production checks; port 4000 locally |
| `IMPORT_ROW_INTERVAL_MS` | api | Pause between import rows, default 1000; tests set 0 |
| `OPEN_LIBRARY_BASE_URL` | api | E2E only (fake Open Library); refused in production |
| `WIKIMEDIA_BASE_URL` | api | Tests only (fake Wikidata and Wikipedia); refused in production |
| `CRON_SECRET` | api + GitHub secret | Tick authentication; 16+ characters, required in production. Unset: every tick answers 401 |
| `JOBS_ENABLED` | api | `true` (default) starts pg-boss on boot; `false` uses the in-memory fake (tests) |
| `API_URL` | GitHub secret | Base URL the cron-tick workflow calls |
| `OPEN_LIBRARY_CONTACT` | api | Contact in the Open Library and Wikimedia User-Agent. Required in production; defaults to a placeholder elsewhere. An example.com value counts as unset |
| `API_URL` | web | Render URL, used by rewrites and the wake-up ping |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | web | Push subscription (F1.5, not read yet) |
| `NEXT_PUBLIC_WEB_URL` | web (optional) | Public origin for absolute links in shared-profile previews; the request host when empty |
| `E2E_PROD`, `E2E_DATABASE_URL`, `E2E_SMTP_URL`, `MAILPIT_URL`, `OL_PORT`, `NEXT_DIST_DIR` | e2e only | Test stack settings, described in `apps/e2e/README.md` |

**Local development:** `docker compose up` starts Postgres 16 and Mailpit (UI at `localhost:8025`); `pnpm dev` runs web (`:3000`) and API (`:4000`) through Turborepo; `pnpm db:migrate` and `pnpm db:seed`. The seed loads the genre list and, on a local database outside production only, sample data: `admin@`, `maria@` and `tom@verso.local` (password `verso-dev-password`; tom is private) with a few books, sessions, a highlight, a review and follows.

---

## 14. CI/CD and deployment

**`.github/workflows/ci.yml`** (pull requests, `main` and `develop`): install with pnpm cache → three jobs, all with a Postgres service and all skipped on a pull request that changes only documents (`*.md`, `docs/`, `specs/`, `.claude/`). `ci`: lint → typecheck → migrations → unit and integration tests → build → start the compiled API with production dependencies and `NODE_ENV=production` and require `200` from `/health`. `docker`: build the API image, run it against an empty database and require `200` from `/health`. `e2e` (three shards): Playwright with Chromium and a Mailpit service on the production build; the report and traces are uploaded when it fails. Turborepo caches tasks.

**Deploy:**

- **Web:** Vercel Git integration; preview deployment per PR; production from `main`.
- **API:** Render auto-deploy from `main` using `apps/api/Dockerfile`, described by the `render.yaml` Blueprint. The container runs `prisma migrate deploy`, then `node` directly. Health check `GET /health`. `packages/shared` ships TypeScript sources, so the compiled API runs with its own loader, `apps/api/register-ts.mjs`, which transpiles only `.ts` files and fits the 512 MB and 0.1 CPU of Render Free (SPEC 66). `dev` uses `@swc-node/register`.
- **Database:** Neon project `verso` with branch `main`; optional Neon branch per PR later.

**`.github/workflows/cron-tick.yml`:** `schedule: '0 * * * *'` → `curl -X POST -H "x-cron-secret: $CRON_SECRET" $API_URL/internal/cron/tick` with retries (the first attempt may hit a cold start).

Migrations are forward-only; never edit a migration after it's merged.

The step-by-step deploy checklist is in `docs/DEPLOY.md`.

---

## 15. Observability

- Structured JSON logs with `pino` (request id, user id, route, duration); Render keeps recent logs.
- `GET /health` answers `{ status: "ok" }`. It does not check the database or the job queue.
- Errors are logged with stack traces server-side; the client only sees problem+json.
- Sentry's free tier is a candidate for later; not in F1.

---

## 16. Decision log (ADRs)

Each decision gets a short file in `docs/adr/` (context, decision, consequences). Initial set:

1. **ADR-001 Free-tier-only infrastructure.** Portfolio project with ~5 users; no card. Consequence: cold starts, external cron, interface boundaries for providers.
2. **ADR-002 pg-boss instead of Redis + BullMQ.** One fewer service; transactional enqueue in the same database. Consequence: polling load on Postgres, acceptable at this scale; `JobQueue` interface allows swapping to BullMQ.
3. **ADR-003 Same-origin API proxy through Next.js.** No custom domain; first-party cookies. Consequence: an extra hop; long requests limited by proxy timeouts, so heavy work goes to jobs.
4. **ADR-004 Works/editions catalog with lazy persistence.** Avoids Goodreads-style edition chaos and junk entries. Consequence: work pages may read through cache for books nobody has added.
5. **ADR-005 Ratings stored as 0–100.** Display scale is a user preference; no migrations when scales change.
6. **ADR-006 Three-level visibility with inheritance.** Fine-grained privacy with simple defaults. Consequence: all reads of others' content go through one resolver.
7. **ADR-007 PWA instead of a native app.** One codebase, free distribution. Consequence: iOS push requires installation; no haptics on iOS.
8. **ADR-008 Email over HTTPS (Brevo).** Render Free blocks SMTP. Consequence: single-sender address until a domain exists.
9. **ADR-009 External cron for scheduling.** Render Free sleeps. Consequence: hourly granularity for reminders.
10. **ADR-010 Modular monolith with pure domain classes.** Right-sized for the project; business rules testable in isolation.
11. **ADR-011 Wikimedia as a second catalog source.** Free descriptions in the reader’s language, matched by id. Consequence: best effort, books without a match look as before.
