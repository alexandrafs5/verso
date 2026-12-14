# SPEC 47 — Job queue (pg-boss) and hourly cron tick (M9.1)

> **Status:** Implemented
> **Depends on:** SPEC 01, SPEC 11
> **Date:** 2026-12-11
> **Note (SPEC 49):** `JobName` stays `string`; M9.3 did not narrow it to a union.
> **Objective:** Put pg-boss behind the `JobQueue` interface and add `POST /internal/cron/tick`, protected by a shared secret and called hourly by a GitHub Actions workflow, so later tasks can register scheduled jobs without any new plumbing.

## Why this spec exists

Render Free sleeps, so pg-boss's own scheduler cannot carry business schedules (ARCHITECTURE §2 "Scheduling while the API sleeps", ADR-009). An external hourly call wakes the API and enqueues whatever is due. M9.3 (`maintenance.cleanup`), P6 (`reminders.daily`) and the import jobs need two things first: a queue they can enqueue to and work from, and a tick that asks them "is something due?". This task builds only that plumbing. It ships no real job.

## Scope

**In:**

- `apps/api/src/infra/jobs/`: `JobQueue` interface and `JOB_QUEUE` token, `JobName` type, `PgBossJobQueue`, `InMemoryJobQueue` (fake for tests), `JobsModule` (global), `jobs-env.ts`.
- `pg-boss` dependency in `apps/api` (reason: ADR-002, the queue lives in the same Postgres).
- pg-boss starts on API boot (`onApplicationBootstrap`), stops on shutdown. It connects with `DIRECT_DATABASE_URL`, owns the `pgboss` schema, polls every 10 s, retry limit 3.
- Env flag `JOBS_ENABLED` (default `true`). When `false`, `JOB_QUEUE` is the in-memory fake and nothing touches the `pgboss` schema.
- `apps/api/src/modules/cron/`: `CronModule`, `CronController` with `POST /internal/cron/tick`, `CronSecretGuard`, `CronService`, and the `TICK_TASKS` registry token (multi-provider, empty today).
- `CRON_SECRET` env var, required when `NODE_ENV=production`, optional otherwise. With no secret configured the tick answers 401 to every call (never open).
- Tick response `200 { "ranAt": "<ISO>", "tasks": [] }`, where `tasks` lists the name and outcome of each registered `TickTask`. A task that throws is logged and reported as `failed`; the other tasks still run and the response is still 200.
- `.github/workflows/cron-tick.yml`: hourly plus `workflow_dispatch`, curl with retries for cold starts.
- Docs: `ARCHITECTURE.md` (§4 layout note, §7 `cron` row stays, §9 note on the registry, §13 `JOBS_ENABLED`), `apps/api/.env.example`, `ROADMAP.md` tick.
- Tests: unit, integration (real Postgres, including pg-boss) and e2e (see Acceptance criteria).

**Out of scope (for future specs):**

- Any real job: `maintenance.cleanup` (M9.3), `reminders.daily` (P6), `email.send`, `push.send`, `import.goodreads`. `JobName` stays `string` until the first real job narrows it.
- The `Notification` table and events (M9.2).
- A heartbeat or demo job. The tick enqueues nothing today.
- Moving auth emails onto the queue.
- A job dashboard, admin UI or job metrics.
- Tick endpoint rate limiting beyond the secret (the secret is the protection, ARCHITECTURE §10).
- Setting the GitHub secrets `CRON_SECRET` and `API_URL` (the human does it, see Risks).

## Data model

No Prisma model and no migration. pg-boss creates and owns its `pgboss` schema (ARCHITECTURE §5.3).

```ts
// apps/api/src/infra/jobs/job-queue.ts
// string for now; M9.3 narrows it to a union with the first real job name
export type JobName = string;

export interface JobQueue {
  enqueue<T extends object>(
    name: JobName,
    data: T,
    opts?: { singletonKey?: string; startAfter?: Date },
  ): Promise<void>;
  work<T extends object>(name: JobName, handler: (data: T) => Promise<void>): void;
}
export const JOB_QUEUE = Symbol('JOB_QUEUE');

// apps/api/src/modules/cron/tick-task.ts
export interface TickTask {
  readonly name: string;
  run(now: Date): Promise<void>; // enqueue what is due; must be idempotent per hour
}
export const TICK_TASKS = Symbol('TICK_TASKS');
```

Env (`apps/api/src/infra/jobs/jobs-env.ts`, Zod, same pattern as `storage-env.ts`):

| Var | Rule |
| --- | --- |
| `JOBS_ENABLED` | `'true' \| 'false'`, default `true` |
| `CRON_SECRET` | Production: required, 16+ characters. Elsewhere: optional, any non-empty value (`.env.example` ships `change-me`) |
| `DIRECT_DATABASE_URL` | Required when `JOBS_ENABLED` is `true`; the API does not boot without it unless jobs are off |

Contract: the tick request has no body. The response is a small object; it is not part of `packages/shared` because only the workflow calls it. The 401 uses problem+json with code `UNAUTHENTICATED`.

## Implementation plan

1. `jobs-env.ts` and unit tests: defaults, `JOBS_ENABLED=false`, `CRON_SECRET` too short, missing in production.
2. `JobQueue` interface, `JOB_QUEUE` token, `InMemoryJobQueue` (records enqueued jobs, runs `work` handlers on demand, honors `singletonKey` by dropping a duplicate pending job) and its unit tests.
3. `PgBossJobQueue` with `onApplicationBootstrap` start and `onApplicationShutdown` stop, settings from ARCHITECTURE §9. `JobsModule` (global) picks pg-boss or the fake from `JOBS_ENABLED`. Integration test on the local Postgres: enqueue a job, a worker receives it; a second enqueue with the same `singletonKey` while the first is pending creates no second job. Uses a test-only job name and cleans its queue.
4. `TickTask` interface, `TICK_TASKS` token, `CronService.runTick(now)` with the isolation rule (a throwing task does not stop the others). Unit tests: no tasks, two tasks, one throws.
5. `CronSecretGuard`: reads `x-cron-secret`, compares with `crypto.timingSafeEqual` after hashing both sides to equal length, rejects when no secret is configured. Unit tests: right secret, wrong secret, missing header, unconfigured secret.
6. `CronController` (`POST /internal/cron/tick`, outside the `/api` prefix, as the bootstrap already excludes only `health`) and `CronModule`. Update `setupApp` so `internal/cron/tick` is also excluded from the global prefix. Wire `JobsModule` and `CronModule` into `AppModule`. Integration test: 401 without header, 401 with a wrong secret, 401 when no secret is configured, 200 with the right secret and `tasks: []`, and the guard never reaches the service on failure.
7. `.github/workflows/cron-tick.yml`. No automated run possible; verify the YAML parses (`actionlint` if present, else visual check) and that it matches ARCHITECTURE §14.
8. Docs and env: `.env.example` (`JOBS_ENABLED`, `CRON_SECRET`), ARCHITECTURE edits, ROADMAP tick.
9. `e2e`: add `CRON_SECRET` and `JOBS_ENABLED: 'true'` to `apiEnv` in `apps/e2e/playwright.config.ts`, a `CRON_SECRET` constant in `apps/e2e/support/env.ts`, and `apps/e2e/tests/cron-tick.spec.ts` through `page.request` (no UI screen exists): 401 without secret, 401 with wrong secret, 200 with the right one, and `GET /health` still answers after the API booted with pg-boss on. No catalog data is needed.

## Acceptance criteria

- [x] `pnpm lint && pnpm typecheck && pnpm test` pass.
- [x] `JobQueue` has two implementations, `PgBossJobQueue` and `InMemoryJobQueue`, and no other code imports `pg-boss`.
- [x] With `JOBS_ENABLED=true`, the `pgboss` schema exists after boot (integration test); with `JOBS_ENABLED=false` the factory returns the in-memory fake and never connects (unit test).
- [x] A job enqueued through `PgBossJobQueue` reaches the registered worker (integration test, real Postgres).
- [x] Two enqueues with the same `singletonKey` while the first is pending produce one job.
- [x] `POST /internal/cron/tick` with the right `x-cron-secret` answers 200 with `ranAt` and `tasks: []`.
- [x] The same call with a wrong secret, no header, or with `CRON_SECRET` unset answers 401 problem+json `UNAUTHENTICATED`. Nest guards run before the handler, so no task runs; the unit level is enough for this.
- [x] A throwing `TickTask` is reported `failed`, the other tasks still run (unit test on `CronService`; the controller only returns its result).
- [x] The secret is compared in constant time (`timingSafeEqual`); the secret never appears in logs (add `req.headers["x-cron-secret"]` to the pino redact list in `app.module.ts`).
- [x] The API fails to boot in production without a `CRON_SECRET` of 16+ characters (unit test on the env loader).
- [x] `.github/workflows/cron-tick.yml` runs hourly and by `workflow_dispatch`, sends the header from `secrets.CRON_SECRET`, calls `${{ secrets.API_URL }}/internal/cron/tick`, retries on cold start and fails the run on a non-2xx answer.
- [x] `.env.example`, ARCHITECTURE and ROADMAP are updated.
- [x] E2E files that must pass: `apps/e2e/tests/cron-tick.spec.ts`. Existing e2e files still pass at Close (full run).

### UI states

N/A: this spec touches no UI. No screen, component, theme or width changes, so the UI states checklist, the axe scan and the mobile case do not apply.

## Decisions

- **Yes:** the tick runs a registry of `TickTask` providers, empty today. M9.3 and P6 register theirs without touching `CronService`. **No:** a heartbeat job. It would be throwaway code and a fake row in `pgboss` every hour.
- **Yes:** pg-boss starts on boot with `DIRECT_DATABASE_URL`. Workers must be running for jobs enqueued by request handlers, not only after a tick. **No:** lazy start on first tick; it leaves such jobs unworked until the next hour.
- **Yes:** `JOBS_ENABLED=false` swaps in the in-memory fake, so unit and unrelated integration tests never poll Postgres. The default stays `true` so production cannot lose jobs by omission.
- **Yes:** a fake queue for all tests plus one real-Postgres test for `PgBossJobQueue`. **No:** fake only; the production path would be untested until deploy.
- **Yes:** `JobName` is `string` in this task and narrows to a union with the first real job (M9.3). `never` would make the interface untestable.
- **Yes:** tick failure of one task does not fail the call. A 5xx makes the workflow retry the whole tick, which would re-run tasks that already succeeded.
- **Yes:** unset `CRON_SECRET` rejects every tick instead of allowing it. An open internal endpoint is worse than a dead cron.
- **Yes:** workflow has `workflow_dispatch` so the human can run the tick by hand after setting the secrets. **No:** a tick more often than hourly; ADR-009 accepts hourly granularity.
- **No:** a `Notification` table or any job here (M9.2, M9.3). Scope rule.

## Risks

| Risk | Mitigation |
| --- | --- |
| pg-boss polling keeps Neon awake and burns compute hours | Poll interval 10 s per ARCHITECTURE §3; the API sleeps on Render anyway when idle, so polling stops with the process. |
| pg-boss against the Neon pooled URL breaks (it needs session features) | Use `DIRECT_DATABASE_URL` only. |
| First workflow attempt hits a cold start and times out | `curl --retry 5 --retry-all-errors --retry-delay 15 --max-time 90`. |
| GitHub secrets not set, so the cron fails silently every hour | Listed under HAND TESTS in the final report; the human sets `CRON_SECRET` and `API_URL`, then runs the workflow by hand once. |
| `pgboss` schema lives in the same DB as Prisma migrations | Prisma ignores schemas it does not manage; the full test suite and the e2e stack (fresh `verso_e2e` database) run with pg-boss present. |
| Another test suite shares the Postgres and sees pg-boss tables | Integration test uses a unique test queue name and deletes it afterwards; the rest of the suite runs with `JOBS_ENABLED=false`. |

## What is **not** in this spec

- Any real job, notification, reminder, cleanup or import.
- A heartbeat job, job dashboard or admin UI.
- Email moved onto the queue.
- A UI of any kind.
- Setting up the GitHub secrets or deploying; the human does that.

Each one of those, if it lands, goes in its own spec.
