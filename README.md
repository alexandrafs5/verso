# Verso

[![CI](https://github.com/alexandrafs5/verso/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/alexandrafs5/verso/actions/workflows/ci.yml)

Verso is a personal reading platform: a library, reading progress and streaks, highlights, reviews, stats and reader profiles. It is a portfolio project built with production habits (typed contracts, layered backend, tests on every code change) under one hard rule: it runs entirely on free tiers, with no credit card.

## Live demo

**[verso-books.vercel.app](https://verso-books.vercel.app)**

The API runs on free hosting that sleeps when idle, so the first request can take about a minute. Create your own account to try it.

## Screenshots

All data below is fictional.

![Home, with the books being read, the streak and the yearly goal](docs/screenshots/home.png)

| Library | Book page |
| --- | --- |
| ![Library grid with status tabs](docs/screenshots/library.png) | ![Book page with progress and a highlight](docs/screenshots/book.png) |

| Stats | Profile |
| --- | --- |
| ![Stats with yearly totals, pages per month and genres](docs/screenshots/stats.png) | ![Reader profile with favorite books](docs/screenshots/profile.png) |

![Home in the dark theme](docs/screenshots/home-dark.png)

## Features

- **Library** with reading statuses, custom tags, archive, and books added by hand when the catalog does not have them.
- **Progress** by page or percentage, rereads, daily streaks and a yearly goal.
- **Annotations:** highlights, bookmarks and notes.
- **Ratings and reviews**, with spoiler marks.
- **Stats:** totals, charts, genres and a reading calendar.
- **Profiles:** public or private, followers and follow requests, per-item visibility.
- **Catalog** from Open Library, completed with Wikidata and Wikipedia.
- **Your data:** import from Goodreads, export to CSV or JSON, delete your account.
- **English and Spanish**, light and dark, responsive from phone to desktop, built against WCAG 2.1 AA.

An installable PWA with reminders is planned and not built yet. See the [roadmap](ROADMAP.md).

## Architecture

```mermaid
flowchart LR
  UI["Browser<br/>(React, TanStack Query)"]

  subgraph Vercel["Vercel"]
    WEB["apps/web<br/>Next.js: SSR + /api proxy"]
  end

  subgraph Render["Render"]
    API["apps/api<br/>NestJS: REST, auth, job workers"]
  end

  DB[("Neon Postgres<br/>data + job queue")]
  FILES[("Supabase Storage<br/>avatars, covers")]
  CATALOG["Open Library<br/>Wikidata, Wikipedia"]
  MAIL["Brevo email API"]
  CRON["GitHub Actions<br/>hourly tick"]

  UI -->|same origin| WEB
  UI -->|direct upload, signed URL| FILES
  WEB -->|rewrite| API
  API --> DB
  API --> FILES
  API --> CATALOG
  API --> MAIL
  CRON --> API
```

- **Modular monolith.** Each API module goes `controller → service → domain / repository`. Business rules live in plain classes with no framework or database imports, so they are unit tested directly.
- **One contract.** Zod schemas in `packages/shared` validate every request and type both apps.
- **Access control in one place.** Every read of another reader's content goes through the profile access and visibility policies; every change checks ownership.
- **Replaceable services.** Catalog, job queue, email and file storage sit behind interfaces. Tests use fakes.
- **Free-tier workarounds.** Session cookies stay first-party through the proxy, Postgres doubles as the job queue, and an external cron wakes the sleeping API.

Details are in [ARCHITECTURE.md](ARCHITECTURE.md).

## Stack

| Area | Choice |
| --- | --- |
| Language | TypeScript, pnpm workspaces, Turborepo |
| Web | Next.js (App Router), React, Tailwind CSS, TanStack Query, next-intl |
| API | NestJS, Better Auth, Zod |
| Data | PostgreSQL, Prisma, pg-boss |
| Tests | Vitest, Playwright, axe |
| Hosting | Vercel, Render, Neon, Supabase, Brevo |

## Run it locally

You need Node 22.15 or later, pnpm (the version in `package.json`) and Docker.

```bash
git clone https://github.com/alexandrafs5/verso.git
cd verso
pnpm install

cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local

docker compose up -d --wait   # Postgres and Mailpit
pnpm --filter @verso/api db:generate
pnpm db:migrate
pnpm db:seed                  # genres and sample data; prints the sample sign-in
pnpm dev                      # web on :3000, API on :4000
```

Open <http://localhost:3000>. Emails sent by the app appear in Mailpit at <http://localhost:8025>.

Google sign-in and file uploads need their own keys in `apps/api/.env`. The rest works with the example values.

## Tests

```bash
pnpm lint && pnpm typecheck
pnpm test                                               # unit and integration, needs Postgres
pnpm --filter @verso/e2e exec playwright install chromium   # once
pnpm test:e2e                                           # browser tests, see apps/e2e/README.md
```

Integration tests run against a real Postgres. Browser tests run the whole app against a fake catalog, without network access. On pull requests that change code, CI runs lint, types, tests, the production build, the Playwright suite and a check of the API container image.

## Decisions

Each one has its context and consequences in [docs/adr](docs/adr/README.md).

| ADR | Decision |
| --- | --- |
| [001](docs/adr/001-free-tier-only-infrastructure.md) | Free-tier-only infrastructure |
| [002](docs/adr/002-pg-boss-instead-of-redis.md) | pg-boss instead of Redis and BullMQ |
| [003](docs/adr/003-same-origin-api-proxy.md) | Same-origin API proxy through Next.js |
| [004](docs/adr/004-works-editions-lazy-persistence.md) | Works and editions catalog with lazy persistence |
| [005](docs/adr/005-ratings-stored-as-0-100.md) | Ratings stored as 0-100 |
| [006](docs/adr/006-three-level-visibility.md) | Three-level visibility with inheritance |
| [007](docs/adr/007-pwa-instead-of-native-app.md) | PWA instead of a native app |
| [008](docs/adr/008-email-over-https.md) | Email over HTTPS |
| [009](docs/adr/009-external-cron-scheduling.md) | External cron for scheduling |
| [010](docs/adr/010-modular-monolith-pure-domain.md) | Modular monolith with pure domain classes |
| [011](docs/adr/011-wikimedia-as-second-catalog-source.md) | Wikimedia as a second catalog source |

## More

- [ARCHITECTURE.md](ARCHITECTURE.md): how it is built.
- [docs/DESIGN.md](docs/DESIGN.md): screens, states, tokens and copy.
- [ROADMAP.md](ROADMAP.md): what is done and what comes next.
- [docs/DEPLOY.md](docs/DEPLOY.md): production checklist.
- [specs/](specs): one spec per piece of work.

Work is spec-driven: each task gets a written spec that a person approves before an AI coding assistant implements it, and every pull request is reviewed.
