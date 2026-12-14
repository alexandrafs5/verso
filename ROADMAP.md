# Verso — Roadmap

Build order for F1 and F1.5, one task per branch and PR. Each milestone ends with something you can use. Check items off in the PR that completes them.

Screen ids (S1, P2, …) refer to `docs/DESIGN.md`; section numbers (§) refer to `ARCHITECTURE.md`.

---

## F1 — Core web

### M0. Foundations

- [x] **M0.1** Monorepo: pnpm workspaces, Turborepo, `apps/web`, `apps/api`, `packages/shared`, `packages/i18n`, `packages/config` (tsconfig, ESLint, Prettier). §4
- [x] **M0.2** `docker-compose.yml` with Postgres 16 and Mailpit; `.env.example` for both apps. §13
- [x] **M0.3** NestJS skeleton: `/api` prefix, pino logging, helmet, global Zod validation pipe, problem+json filter, `GET /health`. §8 §15
- [x] **M0.4** Prisma setup, first migration (empty), PrismaService, seed script scaffold.
- [x] **M0.5** Next.js skeleton: App Router, `/api/:path*` rewrite to the API, TanStack Query provider, typed `api-client` with waking-state handling and retries. §2
- [x] **M0.6** CI workflow: lint, typecheck, unit, integration (Postgres service), build. §14
- [x] **M0.7** `docs/adr/` with ADR-001 to ADR-010 (short). §16

**Done when:** `pnpm dev` shows a web page that calls `/api/health` through the proxy; CI is green.

### M1. Design system and app shell

- [x] **M1.1** Tokens (`tokens.css`) for light and dark from DESIGN.md; next-themes (system default); fonts (Cormorant Garamond, Inter) via `next/font`.
- [x] **M1.2** shadcn/ui install and restyle: Button, Input, Select, Dialog, Sheet, DropdownMenu, Tabs, Tooltip, Toast, Skeleton, Switch.
- [x] **M1.3** Verso components: BookCover, GeneratedCover, ProgressBar, RatingDisplay, RatingInput, StatusDropdown, AddToLibraryButton, TagChip, LockToggle, EmptyState, ErrorState. Component tests for RatingInput and ProgressBar.
- [x] **M1.4** `Rating` and `GeneratedCover` in `packages/shared` with unit tests. §6
- [x] **M1.5** i18n: next-intl with `packages/i18n` (en, es), locale detection, plural and date formatting.
- [x] **M1.6** Authenticated app shell: top bar (desktop) and bottom tab bar (< 768px), avatar menu, notification bell placeholder, waking-server banner.

**Done when:** a demo page shows every component in light/dark, EN/ES, desktop/mobile.

### M2. Auth and onboarding

- [x] **M2.1** Better Auth in the API (Prisma adapter, email + password, Google), mounted at `/api/auth`; `SessionGuard`, `AdminGuard`, `@CurrentUser()`. §7 §10
- [x] **M2.2** User extensions (username, settings fields, role); `UsernamePolicy` with tests.
- [x] **M2.3** `EmailProvider`: SMTP (Mailpit) locally, Brevo in production; verification and reset emails in EN/ES. §9
- [x] **M2.4** Screens P2: sign in, create account (split layout with rotating public-domain quote), verify email, forgot and reset password.
- [x] **M2.5** P3 onboarding (7 steps, later 8 with the bio step added by the `fix/onboarding-bio-step` branch; the last step "Import from Goodreads" links to S15, which ships in M11 — until then the step shows only Skip) + `GET/PATCH /v1/me`, `/v1/me/settings`, username availability, avatar upload (Supabase signed URL, WebP compression).
- [x] **M2.6** Rate limiting on auth routes; integration tests for sign-up, sign-in, guards.

**Done when:** a new user can register (email or Google), verify, finish onboarding and land on an empty Home.

### M3. Catalog

- [x] **M3.0** `@nestjs/throttler` on `/v1`: search 60/min/user, writes 120/min/user, plus `/v1/me` username availability and avatar upload URL limits (deferred from M2.6). §10
- [x] **M3.1** `CatalogProvider` + `OpenLibraryProvider` (search, work, editions, ISBN, author) with `ExternalCache`, User-Agent, timeouts. Fixture-based tests. §7
- [x] **M3.2** Catalog tables and migration (Work, Edition, Author, WorkAuthor, Genre, WorkGenre, Series). §5.3 (`ExternalCache` already exists, created in M3.1.)
- [x] **M3.3** `GET /v1/search/books`, `/v1/works/{ref}`, `/editions`, `/v1/authors/{ref}`, `/v1/series/{id}`, `/v1/isbn/{isbn}`.
- [x] **M3.4** Top-bar search with quick results dropdown, ⌘K and recent searches (stored in localStorage); S2 search results page (Books tab), including genre-filtered results through `?genre=`.
- [x] **M3.3b** Search relevance and duplicate collapse: near-duplicate works merged by normalized title and main author, long tail of 1-edition entries folded behind "Show more matches". Fixture tests with the "pedro paramo" query. Needs a spec amendment to SPEC 13 and SPEC 15. Do before M3.5. §7
- [x] **M3.5** S3 work page, S4 edition selector modal, S5 author page, S6 series page. Includes the S3 genre chips (chip-to-subject mapping and `Genre` seed), which link to `/search?genre=` from M3.4.

**Done when:** you can search "Pedro Páramo", see one result, open the work, browse editions and the author.

### M4. Library

- [x] **M4.1** UserBook (including nullable `progressStyle`, see M5.3), Reading, Tag, UserBookTag tables; `ReadingLifecycle` with full unit tests (state diagram in §6.1).
- [x] **M4.2** Add to library (persists work + edition + authors lazily); AddToLibraryButton wired everywhere; fills `libraryStatus` in catalog responses; checks that the edition belongs to the work and validates reading dates (SPEC 19; date edits also in M5.4).
- [x] **M4.3** Status changes and lifecycle endpoints (finish, reread, abandon, resume, start over).
- [x] **M4.4** S7 library: status tabs with counts, tag chips filter, sort, grid/list, hover overlay (SPEC 22).
- [x] **M4.4b** Change the saved edition from the work page (`PATCH` with `editionRef`), and show the saved edition's cover there. Progress conversion stays in M5.2.
- [x] **M4.5** Tags CRUD with colors; Settings → Tags. Also from M4.4 (SPEC 22): tag assignment (`PUT /v1/library/{id}/tags`), tags in the library quick menu and the "Manage tags" link on S7 (SPEC 23).
- [x] **M4.6** Archive, restore, delete permanently (dialog of S8, opened from the S7 card menu and the work page until S8 exists); Settings → Data → archived books (SPEC 24).

Deferred to the end of F1 or F1.5 (SPEC 20): series positions ("Book 2 of 5") and series stored in our own tables.

**Done when:** you can add books in any status, organize them with tags, and archive or delete them.

### M5. Reading progress and Home

- [x] **M5.1** `Progress` value object and `StreakCalculator` with unit tests (time zones, edge days).
- [x] **M5.2** ReadingSession table; sessions endpoints; `suggestFinish`; edition change converts progress.
- [x] **M5.3** S9 Log progress modal (pages/percent toggle, date, "+N pages" helper, finish dialog with brass shimmer). The toggle starts on `User.progressStyle` and the last choice is **remembered per book** in `UserBook.progressStyle` (DESIGN S9); a book without a page count is always percentage.
- [x] **M5.4** S8 book detail: header, Sessions tab, Readings tab (editable dates, "Date unknown"), rating input in user's scale (SPEC 28).
- [x] **M5.5** `GET /v1/home` aggregate + S1 Home: changing greeting, currently reading carousel, streak (7 days), yearly goal, this month, want to read, empty state.
- [x] **M5.6** `GET /v1/me/goals/{year}` and Settings → Yearly goal (the `YearlyGoal` table and `PUT` already exist from M2.5).

**Done when:** you can read a book in Verso end to end: start, log sessions, see the streak, finish, reread.

### M6. Annotations and reviews

- [x] **M6.1** Annotation and Note tables; `VisibilityResolver` with unit tests (all inheritance paths).
- [x] **M6.2** Annotations endpoints; S8 Annotations tab (highlights with brass bar, bookmarks, nested notes, lock toggles, long-note collapse).
- [x] **M6.3** Book-level privacy menu (hide from profile, annotation visibility). Also adds "hide from profile" to the library quick menu (SPEC 22).
- [x] **M6.4** Review table and endpoints; S8 Review tab with required spoiler question for public reviews.
- [x] **M6.5** Home "Recent highlights" section.
- [x] **M6.6** Annotations, ratings and reviews are allowed by reading history, not by current status.

### M7. Stats

- [x] **M7.1** Stats queries (§6.2) with integration tests on seeded data; per-user cache and invalidation.
- [x] **M7.2** S10: period selector (year, month, custom range, all time), headline numbers, goal, charts (Recharts with tokens), top authors, genres, records.
- [x] **M7.3** Reading calendar heatmap.
- [x] **M7.4** S10: open a genre or an author to see the finished books behind its number (SPEC 38).

### M8. Profiles and social

- [x] **M8.1** Follow and FollowRequest tables; `ProfileAccessPolicy` and `FollowPolicy` with unit tests.
- [x] **M8.2** Profile endpoints (header, library, reviews, highlights) with access checks + integration tests for every rule.
- [x] **M8.3** S11 profile (own and others'), four favorites, private-profile view, follow/requested/following button.
- [x] **M8.4** Followers/following modal, remove follower, pending requests with accept/decline; switching to public accepts pending requests.
- [x] **M8.5** User search (S2 Users tab and quick results); Settings → Privacy (profile visibility, defaults, hidden books list).
- [x] **M8.6** Public reviews list on S3 (public profiles only, spoiler-hidden).
- [x] **M8.7** SSR public profile with Open Graph image.

### M9. Notifications and scheduling

- [x] **M9.1** pg-boss behind `JobQueue`; `POST /internal/cron/tick` with secret; `cron-tick.yml` workflow. §9
- [x] **M9.2** Notification table, events from social and imports; S12 dropdown and full page; unread count in the bell.
- [x] **M9.3** `maintenance.cleanup` job (cache, old notifications, Supabase keep-alive).

### M10. Manual books and admin

- [x] **M10.1** S14 create manual book (cover upload or generated preview); private + review PENDING.
- [x] **M10.2** S16 admin queue: approve, reject, merge (single transaction moving all users' data) with integration tests.
- [x] **M10.3** MANUAL_BOOK_APPROVED notification.

### M11. Goodreads import and export

- [x] **M11.1** `GoodreadsCsvParser` and `ShelfMapper` with unit tests on real-format fixture CSVs.
- [x] **M11.2** ImportJob/ImportItem tables; upload + shelf detection + mapping endpoints.
- [x] **M11.3** `import.goodreads` job (batches, throttling, resumable, NEEDS_REVIEW) + IMPORT_FINISHED notification.
- [x] **M11.4** S15 screens: instructions, mapping, live progress, summary and review list. Also: cleanup of finished import items older than 30 days in `maintenance.cleanup` (moved from M11.3, SPEC 55).
- [x] **M11.5** Export CSV/JSON (Settings → Data).

### M12. Landing, polish and launch

- [x] **M12.1** P1 landing (always-dark hero with bookshelf of generated covers, features, preview, why Verso, CTA, footer) + wake-up ping.
- [x] **M12.2** Settings: all sections complete (S13), delete account. Includes Settings → Profile (photo, display name, username, bio) and the "Edit profile" button on the own profile (DESIGN S13, S11); until then the bio is only set in onboarding step 3.
- [x] **M12.3** Accessibility pass (keyboard, contrast, screen reader labels) and responsive pass on every screen (SPEC 60): page titles, skip link, translated 404 page, tag create focus, 44px controls on touch pointers, no sideways scroll at 320px. The two flaky contrast findings did not reproduce in 20 scans each. Stats calendar cells stay 14px.
- [x] **M12.4** Playwright e2e journeys (§12) in CI, on the production build (SPEC 61). The compiled API starts in production and the deploy checklist is in `docs/DEPLOY.md`.
- [x] **M12.7** Star rating input: larger stars, − and + buttons, visible value and a line of help (from hand testing). Before M12.5.
- [ ] **M12.5** Deploy: Neon, Supabase bucket, Brevo sender, Google OAuth, Render (Dockerfile, migrate on start), Vercel; production smoke test, including 11 rapid sign-ins from one machine returning 429 (checks Render `x-forwarded-for` handling, SPEC 12).
- [ ] **M12.6** README for recruiters: what it is, screenshots, architecture diagram, how to run, decisions (link ADRs).

**F1 done when:** deployed, used daily by you, CI green, README published.

---

### M13. Catalog cleanup

Added from hand testing. Built after M12.7 and before M12.5, so fewer noisy works are saved in production.
Merging translations and rare editions stays out; decide after F1.5.

- [x] **M13.1** Merge more duplicate works; hide colouring books and study guides; fold collections (SPEC 62).
- [x] **M13.2** Descriptions in the reader’s language, first year and missing genre from Wikidata and Wikipedia (SPEC 63).
- [ ] **M13.3** Series with numbers from Wikidata (SPEC 64).
- [ ] **M13.4** Author pages with photo, biography and dates (SPEC 65).

**Done when:** "gatsby" shows one main book, a known series is numbered and a Spanish reader sees Spanish descriptions.

## F1.5 — Mobile as a PWA

- [ ] **P1** Manifest, icons (V monogram), standalone display, safe areas; install banner (Android prompt, iOS instructions).
- [ ] **P2** Serwist service worker: app shell precache, network-first cache for read endpoints, offline fallback page.
- [ ] **P3** Mobile patterns: bottom sheets for modals, Log progress sheet, full-screen annotation editor, swipeable carousel.
- [ ] **P4** Barcode scanner (`@zxing/browser`) in Search with manual ISBN fallback.
- [ ] **P5** Web Push: VAPID keys, subscription endpoints, `push.send` job, service-worker handlers, iOS "install to get notifications" hint.
- [ ] **P6** Daily reminder: settings (on/off, time), `reminders.daily` via cron tick, onboarding optional step.
- [ ] **P7** Vibration on save where supported.

---

## Later phases (outline only — plan in detail when F1.5 ships)

- **F2 Wrapped:** WrappedSnapshot job, favorite highlights, slide viewer, image export (9:16).
- **F3 Feed:** Activity table + writers, Home feed section, likes, comments, notifications. Also direct messages between users: needs its own spec first (message tables, delivery without WebSockets, notifications, and blocking/reporting, which DESIGN lists as [Future] today).
- **F4 Clubs:** decide chapter-progress model first (ARCHITECTURE §5.4), then clubs, membership, schedule, chapter threads, voting.
- **F5 Recommendations:** Claude API (paid, decide budget), verification against the catalog, weekly batch, feedback.
