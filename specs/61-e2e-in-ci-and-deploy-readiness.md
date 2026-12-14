# SPEC 61 — E2E in CI and deploy readiness

> **Status:** Implemented
> **Depends on:** SPEC 58, SPEC 60
> **Date:** 2026-12-14
> **Objective:** Run the Playwright suite against a production build in CI and leave the repository ready to deploy (ROADMAP M12.4).

## Why this spec exists

M12.5 deploys the app.
Today the compiled API does not start: `node dist/main.js` fails with `ERR_MODULE_NOT_FOUND`, because `@verso/shared` exports TypeScript sources.
CI builds the apps but never starts them and never runs the browser tests.

## Scope

**In:**

- **API production start.** `pnpm --filter @verso/api build` followed by `start` boots the API with `NODE_ENV=production`. `start` loads the `@swc-node/register` loader, so node resolves the TypeScript sources of `@verso/shared`. `@swc-node/register`, `@swc/core` and `typescript` move from `devDependencies` to `dependencies`, together with anything else the check in step 1 shows is missing from a production-only install.
- **E2E on a production build.** With `E2E_PROD=1`, Playwright starts the compiled API and `next start` on a fresh `next build`. Without it, the suite runs in dev mode as today.
- **CI job `e2e`.** Three shards, each with its own services. Runs on pull requests and on pushes to `main` and `develop`, with Postgres and Mailpit services and Chromium. It uploads the Playwright report and traces when it fails.
- **CI production boot check.** A step in the existing `ci` job starts the compiled API with `NODE_ENV=production` and placeholder secrets, and requires `200` from `/health`.
- **Last pass.** The full suite is green in both modes. The two flaky contrast checks (import "Keep as manual book", finish-dialog toast) pass 20 repeated runs each (`--repeat-each=20`); a finding that reproduces is fixed at the cause.
- **Environment variables.** `apps/api/.env.example`, `apps/web/.env.example` and ARCHITECTURE §13 list every variable the code reads.
- **Console errors.** Added after approval, on request: notification times pass an explicit `now`, so next-intl no longer logs `ENVIRONMENT_FALLBACK`.
- **Deploy checklist.** A new `docs/DEPLOY.md` lists, for M12.5, every account, variable, secret and manual check.
- **Documents.** ARCHITECTURE §12, §13 and §14, the CLAUDE.md status and commands, `apps/e2e/README.md` and the ROADMAP checkbox.

**Out of scope:**

- Dockerfile, Render, Vercel, Neon, Supabase, Brevo and Google setup (M12.5).
- The root `README.md` (M12.6).
- F1.5.
- The catalog limitations of SPEC 18.
- Branch protection rules. The human sets them in GitHub.
- New user journeys. §12 journeys already have tests.

## Data model

This feature introduces no new data structures and no migration.
It adds one variable read only by the e2e configuration: `E2E_PROD`.

## Implementation plan

1. API production start: change `start`, move the runtime packages to `dependencies`, and check that `build` then `start` answers `/health` with `NODE_ENV=production`. Check the same with a production-only install in a temporary copy.
2. Production mode in `apps/e2e`: `E2E_PROD=1` switches the API and web servers in `playwright.config.ts`. The API keeps `NODE_ENV=development`, because production refuses SMTP and the fake catalog.
3. Full suite in production mode. Fix every failure.
4. Fix the two flaky contrast checks.
5. CI: add the production boot step to `ci` and add the `e2e` job.
6. Environment variable audit.
7. `docs/DEPLOY.md`.
8. Documents and ROADMAP.
9. `e2e`: `pnpm test:e2e` and `E2E_PROD=1 pnpm test:e2e` pass.

## Acceptance criteria

- [x] `pnpm --filter @verso/api build` then `start` with `NODE_ENV=production` and placeholder secrets answers `GET /health` with `200`.
- [x] The same works after a production-only install.
- [x] `pnpm test:e2e` passes locally.
- [x] `E2E_PROD=1 pnpm test:e2e` passes locally.
- [x] The two formerly flaky tests pass 20 repeated runs each.
- [x] On the pull request, the `ci` and `e2e` jobs are green.
- [x] A failed `e2e` job uploads the report as an artifact. Observed with a temporary failing test (PR #88, closed).
- [x] Every variable the code reads is in the matching `.env.example` or is marked as test only in `apps/e2e/README.md`.
- [x] `docs/DEPLOY.md` covers every production variable of ARCHITECTURE §13 and the smoke test of ROADMAP M12.5.
- [x] ARCHITECTURE, CLAUDE.md and ROADMAP no longer say that e2e is missing from CI.
- [x] No test is skipped, marked `test.fail()` or loosened.

## Decisions

- **Yes:** load `@swc-node/register` in production. The dev and e2e servers already run this way, and the change is small.
- **No:** compile `@verso/shared` to `dist`. It needs new import extensions and a build before `pnpm dev`.
- **No:** native Node type stripping. It depends on the Node version and changes every import in `packages/shared`.
- **No:** a bundler. It is a new dependency.
- **Yes:** CI tests the production build. It is what gets deployed.
- **Yes:** local runs stay in dev mode by default. They start faster.
- **Yes:** `e2e` is a separate job, so lint, types and unit tests report early.
- **Yes:** three shards. One worker takes too long for the whole suite.
- **Yes:** the import contrast check switches the theme with `useColorScheme`, which waits for the app to apply it. It did not reproduce locally, then failed on CI: the scan read colors halfway through the theme transition.
- **No:** a change for the finish-dialog toast check. It did not reproduce in 20 runs.
- **Yes:** two other timing races found on the production build are fixed in the tests (username suggestion, closing tooltip).
- **Yes:** the boot check is separate from e2e, because e2e cannot run with `NODE_ENV=production`.
- **Yes:** the Dockerfile stays in M12.5.

## Risks

| Risk                                              | Mitigation                                                                 |
| ------------------------------------------------- | -------------------------------------------------------------------------- |
| Tests that pass in dev fail on a production build | Step 3 runs the full suite before CI is wired                              |
| The suite is slow on a two-core runner            | Three shards with one worker each and a 30 minute job limit                |
| Mailpit is not ready when tests start             | Service health check, plus the existing check in `global-setup.ts`         |
| A secret leaks in an uploaded trace               | CI uses only placeholder secrets and generated users                       |

## What is **not** in this spec

- Deploy (M12.5) and the Dockerfile.
- The root README (M12.6).
- F1.5 and catalog limitations.
