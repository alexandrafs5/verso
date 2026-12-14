# Deploy checklist (ROADMAP M12.5)

Variables are described in ARCHITECTURE.md §13. Deploy setup is in §14. Never commit a real value.

## Before you start

- [ ] Accounts on the free tiers: Neon, Supabase, Brevo, Google Cloud, Render, Vercel. None may need a credit card (ADR-001).
- [ ] Choose the web URL (the Vercel project name). The variables below call it `<web>`.
- [ ] Render and Vercel deploy from `main`. Release `develop` to `main` with a PR once the Dockerfile is merged.

## 1. Neon (database)

- [ ] Create the project `verso` with PostgreSQL 16.
- [ ] Copy the pooled connection string (`DATABASE_URL`) and the direct one (`DIRECT_DATABASE_URL`).

## 2. Supabase (files)

- [ ] Create a project and a **public** Storage bucket named `verso`.
- [ ] Copy the project URL (`SUPABASE_URL`) and the service role key (`SUPABASE_SERVICE_ROLE_KEY`). The key goes to Render only.

## 3. Brevo (email)

- [ ] Verify a single sender. Its address goes in `EMAIL_FROM` as `Verso <address>`.
- [ ] Create an API key (`BREVO_API_KEY`).

## 4. Google (sign-in)

- [ ] Create an OAuth client of type "Web application".
- [ ] Add the redirect URI `https://<web>/api/auth/callback/google`.
- [ ] Publish the consent screen, or add each user as a test user.

## 5. Render (API)

The Dockerfile is part of M12.5. It must:

- install with `pnpm install --frozen-lockfile`,
- run `pnpm --filter @verso/api build`,
- after the build, run `pnpm install --frozen-lockfile --prod` (it keeps everything the API needs to start),
- start from `apps/api` with `./node_modules/.bin/prisma migrate deploy && npm run start`.

Do not start through `pnpm`: it can restore the development dependencies first. CI starts the API with
`npm run start` too.

- [ ] Create a free web service from the Dockerfile, on branch `main`, with health check path `/health`.
- [ ] Set the variables:

| Variable                                   | Value                                  |
| ------------------------------------------ | -------------------------------------- |
| `NODE_ENV`                                 | `production`                           |
| `DATABASE_URL`, `DIRECT_DATABASE_URL`      | from Neon                              |
| `BETTER_AUTH_SECRET`                       | new random value (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL`, `WEB_ORIGIN`            | `https://<web>`                        |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | from Google                            |
| `BREVO_API_KEY`, `EMAIL_FROM`              | from Brevo                             |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET` | from Supabase      |
| `CRON_SECRET`                              | new random value, 16+ characters       |
| `OPEN_LIBRARY_CONTACT`                     | an email address or URL you control    |

Leave `SMTP_URL`, `OPEN_LIBRARY_BASE_URL`, `WIKIMEDIA_BASE_URL`, `AUTH_RATE_LIMIT_ENABLED`, `AUTH_RATE_LIMIT_MAX`, `JOBS_ENABLED` and
`IMPORT_ROW_INTERVAL_MS` unset: the defaults are the production values. Render sets `PORT`.
The API refuses to start in production when `BREVO_API_KEY`, `CRON_SECRET` or `OPEN_LIBRARY_CONTACT` is missing.
`OPEN_LIBRARY_CONTACT` is sent to Open Library and Wikimedia. An `example.com` value counts as missing:
Wikimedia answers it with 403, and books and authors then lose their Wikipedia texts.

## 6. Genres

Migrations do not load the genre list. After the first Render deploy has created the tables, run the seed once
from your machine, in PowerShell:

```powershell
$env:DATABASE_URL = '<Neon direct URL>'
pnpm --filter @verso/api db:generate
pnpm db:seed
Remove-Item Env:DATABASE_URL
```

- [ ] The output says `Seed: genres done.` and creates no sample users.

## 7. Vercel (web)

- [ ] Import the repository with root directory `apps/web` and production branch `main`.
- [ ] Set `API_URL` to the Render URL **before the first build**. The `/api` rewrite is fixed at build time.
- [ ] Optional: set `NEXT_PUBLIC_WEB_URL` to `https://<web>`.

Sign-in does not work on preview deployments, because `WEB_ORIGIN` allows the production URL only.

## 8. GitHub (cron tick)

- [ ] Add the repository secrets `CRON_SECRET` (same value as Render) and `API_URL` (Render URL).
- [ ] Run the "Cron tick" workflow by hand once. The hourly schedule runs only from `main`.

## 9. First admin

No route gives the admin role. After you sign up, run in the Neon SQL editor:

```sql
UPDATE "User" SET "role" = 'ADMIN' WHERE "email" = '<your email>';
```

Sign out and in again.

## 10. Production smoke test

- [ ] `https://<web>/api/health` answers `{"status":"ok"}`.
- [ ] Sign up. The verification email arrives. Verify and finish onboarding.
- [ ] Password reset email arrives and works.
- [ ] Sign in with Google.
- [ ] Upload a profile photo.
- [ ] Search a book, add it, log progress, finish it, rate it and write a review.
- [ ] In Spanish, "The Great Gatsby" and its author show a text "De Wikipedia" (Wikimedia accepts the contact).
- [ ] Add a manual book with a cover.
- [ ] Import a small Goodreads CSV and wait for the finished notification.
- [ ] Export the library.
- [ ] Open a public profile signed out.
- [ ] 11 rapid sign-ins from one machine: the last one returns `429` (Render `x-forwarded-for`, SPEC 12).
- [ ] Repeat with a different forged `X-Forwarded-For` header on each request: it still returns `429`.
- [ ] The "Cron tick" workflow is green.
- [ ] Delete a throwaway account.
- [ ] No console errors and no Content-Security-Policy violations in the browser.
