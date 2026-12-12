# SPEC 49 — Maintenance cleanup job (M9.3)

> **Status:** Implemented
> **Depends on:** SPEC 47, SPEC 48 (also builds on `ExternalCacheStore` from the catalog infra and `FileStorage` from the avatar upload spec)
> **Date:** 2026-12-12
> **Objective:** Register a daily `maintenance.cleanup` job, enqueued by the hourly cron tick, that deletes expired `ExternalCache` rows and notifications older than 90 days and lists the Supabase bucket so the free project is not paused for inactivity.

## Why this spec exists

Two tables grow without bound today: `ExternalCache` (catalog and stats entries, expired rows are never removed) and `Notification` (SPEC 48). Supabase Free also pauses projects after a period of inactivity (ARCHITECTURE §2), and a small app with few avatar uploads can go quiet. This is the first real `TickTask` and the first real job, so it also proves the SPEC 47 plumbing end to end.

## Scope

**In:**

- `apps/api/src/modules/maintenance/`: `MaintenanceModule`, `MaintenanceTickTask` (a `TickTask` named `maintenance.cleanup`), `MaintenanceCleanupJob` (registers the worker), `MaintenanceService` (runs the steps).
- Pure domain rule in `modules/maintenance/domain/`: `NOTIFICATION_RETENTION_DAYS = 90` and `notificationCutoff(now)`. Constants in code, no env vars.
- Daily gate: the tick task enqueues `maintenance.cleanup` on every tick with `singletonKey: 'maintenance.cleanup'` and a new `JobQueue` option `singletonSeconds: 86400`, so pg-boss accepts at most one such job per 24 h slot whatever its state.
- `JobQueue.enqueue` option `singletonSeconds` in `PgBossJobQueue` (forwarded to pg-boss) and `InMemoryJobQueue` (a second enqueue with the same name and key is dropped, whether the first still pending or already run).
- Three independent steps, run in order. A step that throws is logged and does not stop the next; after the last step the job throws if any step failed, so pg-boss retries (limit 3). Steps are idempotent.
  1. Delete expired `ExternalCache` rows through `ExternalCacheStore.deleteExpired()` (already exists, injected by `EXTERNAL_CACHE_STORE`).
  2. Delete notifications with `createdAt` older than 90 days through a new `NotificationsService.deleteOlderThan(cutoff): Promise<number>` (repository `deleteMany`). Read and unread alike.
  3. Storage keep-alive: `FileStorage.list(prefix, limit)` on `avatars/` with limit 1. The result is discarded; the call is the activity. When storage is not configured (`StorageNotConfiguredError`) the step is skipped with a log line and counts as success.
- `FileStorage.list(prefix: string, limit: number): Promise<string[]>` with `SupabaseFileStorage` (Storage REST `POST /object/list/{bucket}` with `{ prefix, limit }`), `InMemoryFileStorage` (records calls, returns configured paths) and `UnconfiguredFileStorage` (rejects with `StorageNotConfiguredError`).
- Register the task: `CronModule` turns `TICK_TASKS` into a factory that injects the task providers. `MaintenanceModule` is imported by `AppModule`.
- The log line of each run states the counts: `maintenance.cleanup: cache=N notifications=N storage=ok|skipped`. No user data in logs.
- Docs: ARCHITECTURE (§9 table row and tick paragraph, §4 layout, "Not built yet" line near §7), ROADMAP tick, `docs/DESIGN.md` untouched.
- Tests: unit, integration (real Postgres) and e2e (see Acceptance criteria).

**Out of scope (for future specs):**

- Cleanup of finished import items older than 30 days. The import tables arrive with M11; M11 adds that step to this job.
- `reminders.daily` and any push (P6, F1.5).
- Cleaning orphan avatars or covers in Supabase. The list call is a keep-alive only.
- Deleting read notifications earlier than 90 days.
- Env-configurable retention, admin trigger, UI, metrics.
- Narrowing `JobName` to a union (see Decisions).
- Setting the GitHub secrets, or deploying. The human does that (SPEC 47 Risks).

## Data model

No Prisma model and no migration. Existing `ExternalCache` and `Notification` tables are only deleted from. The existing `@@index([expiresAt])` serves step 1. Step 2 filters on `createdAt` alone; the table is small (about 5 users, ~90 days of rows), so a sequential scan once a day is acceptable and no index is added.

```ts
// apps/api/src/infra/jobs/job-queue.ts
enqueue<T extends object>(
  name: JobName,
  data: T,
  opts?: { singletonKey?: string; startAfter?: Date; singletonSeconds?: number },
): Promise<void>;

// apps/api/src/infra/storage/file-storage.ts
list(prefix: string, limit: number): Promise<string[]>; // object paths under prefix

// apps/api/src/modules/maintenance/domain/retention.ts
export const NOTIFICATION_RETENTION_DAYS = 90;
export function notificationCutoff(now: Date): Date; // now minus 90 days

// job payload: {} (no data)
```

## Implementation plan

1. Domain: `retention.ts` and its unit tests (cutoff at exact boundary, month and year rollover, DST-independent because it works in UTC milliseconds).
2. `JobQueue` option `singletonSeconds`: `PgBossJobQueue` forwards it, `InMemoryJobQueue` honors it. Unit tests for the fake. Integration test on real Postgres: two enqueues with the same key and `singletonSeconds: 86400` produce one job even after the first was completed by a worker.
3. `FileStorage.list`: interface, `SupabaseFileStorage` (fake `fetch`, same style as the existing tests: URL, body, auth header, non-2xx throws with status only, no key in message), `InMemoryFileStorage`, `UnconfiguredFileStorage`.
4. `NotificationsService.deleteOlderThan` plus repository method. Integration test on real Postgres: rows at 89, 90 and 91 days (only older than 90 go), read and unread both removed, other users' fresh rows kept.
5. `MaintenanceService.run(now)` with the three steps and the failure rule. Unit tests with fakes: all ok, step 1 throws and steps 2 and 3 still run and the job rejects, storage unconfigured is a skip and the run succeeds.
6. `MaintenanceCleanupJob` (registers `work('maintenance.cleanup')` on bootstrap), `MaintenanceTickTask`, `MaintenanceModule`; `CronModule` `TICK_TASKS` factory; wire into `AppModule`. Integration test through `POST /internal/cron/tick` with `InMemoryJobQueue`: the response lists `maintenance.cleanup` `ok`, one job is pending, `runPending` deletes an expired cache row and an old notification and keeps fresh ones; a second tick the same day adds no job.
7. Docs: ARCHITECTURE and ROADMAP edits, and fix the stale comment in `job-queue.ts` (M9.3 no longer narrows `JobName`).
8. `e2e`: update `apps/e2e/tests/cron-tick.spec.ts` (the right-secret case now expects one task, `maintenance.cleanup` with outcome `ok`, and a second call in the same run still answers 200 with the same task). No new UI. See Acceptance criteria.

## Acceptance criteria

- [x] `pnpm lint && pnpm typecheck && pnpm test` pass.
- [x] `POST /internal/cron/tick` with the right secret answers 200 and `tasks` contains `{ name: 'maintenance.cleanup', outcome: 'ok' }`.
- [x] Two ticks in the same 24 h slot create one `maintenance.cleanup` job (unit on the fake, integration on pg-boss including after the first job completed).
- [x] The job deletes every `ExternalCache` row with `expiresAt <= now` and keeps the rest (integration, real Postgres).
- [x] The job deletes notifications older than 90 days, read or unread, and keeps those 90 days old or newer, for every user (integration, real Postgres).
- [x] The job calls `FileStorage.list('avatars/', 1)` once per run; with storage unconfigured it logs a skip and the run still succeeds.
- [x] A step that throws does not stop the following steps; the job rejects after all three ran (unit).
- [x] Logs contain counts only; no user id, path or secret appears (unit on the log call or review).
- [x] No other code imports `pg-boss`; `maintenance` reaches notifications only through `NotificationsService` and the cache only through `EXTERNAL_CACHE_STORE`.
- [x] ARCHITECTURE §9 describes the registered task and drops "empty until M9.3"; ROADMAP M9.3 is ticked.
- [x] E2E files that must pass: `apps/e2e/tests/cron-tick.spec.ts`. Existing e2e files still pass at Close (full run).

### UI states

N/A: this spec touches no UI. No screen, component, theme or width changes, so the UI states checklist, the axe scan and the mobile case do not apply.

## Decisions

- **Yes:** `singletonSeconds: 86400` for the daily gate. pg-boss throttles by time slot regardless of job state. **No:** `singletonKey` with the UTC date alone; with the `short` policy it only blocks while a job is still pending, so a finished job would be enqueued again on the next hourly tick. **No:** run only at one UTC hour; a missed tick skips the day and a manual workflow run does nothing outside that hour.
- **Yes:** `FileStorage.list(prefix, limit)`. Small, fakeable, one more method on an existing port. **No:** a separate `StorageKeepAlive` port; more wiring for one call.
- **Yes:** keep-alive lists `avatars/` with limit 1. Any Storage API request counts as activity and the result is not used.
- **Yes:** three independent steps, job fails at the end if any failed, so pg-boss retries. **No:** stop at the first failure; a broken storage must not block table cleanup.
- **Yes:** retention as code constants (90 days). **No:** env vars; five users, one value, one more thing to set on Render.
- **Yes:** import-items cleanup waits for M11. **No:** a stub step for a table that does not exist (scope rule).
- **Yes:** a new `maintenance` module that calls other modules only through exported services and ports. **No:** a SQL repository that reads `Notification` directly; it would be a sixth cross-module exception.
- **Yes:** `JobName` stays `string`. Narrowing it to a union would force a cast in every queue test that uses a made-up name, for no runtime gain. SPEC 47 said it would narrow; this reverses that on purpose.
- **Yes:** no index on `Notification.createdAt`. A daily scan of a tiny table is cheaper than another index maintained on every insert.

## Risks

| Risk | Mitigation |
| --- | --- |
| pg-boss `singletonSeconds` does not combine with the `short` queue policy and `singletonKey` as expected | Plan step 2 integration test runs on real Postgres and covers completed-then-reenqueued. If it fails, stop and ask; fallback is a stored "last run" marker, which needs its own spec. |
| Supabase list endpoint shape differs from the docs | Verified with `ctx7` before coding; the fake-`fetch` test pins URL and body. The real call is a HAND TEST after deploy. |
| Supabase pause rule counts only some request types | ARCHITECTURE §2 already says to verify the current rule at setup; listed under HAND TESTS. |
| The job runs while the API sleeps | The hourly tick wakes the API and the pg-boss worker starts on boot, so the job is picked up within the polling interval. |
| A 24 h slot is aligned to epoch time, not to the first tick | Harmless: at most one run per slot, and every step is idempotent. |

## Hand tests

- Set the GitHub secrets `CRON_SECRET` and `API_URL`, run the cron-tick workflow once, and confirm the `maintenance.cleanup` log line on Render.
- After deploy, confirm the real Supabase list call answers 200 (the log says `storage=ok`).
- Check the current Supabase Free pause rule still counts a Storage API call as activity.

## What is **not** in this spec

- Import-items cleanup, `reminders.daily`, push.
- Orphan file cleanup in Supabase, earlier deletion of read notifications.
- Env-configurable retention, admin or UI trigger, job metrics.
- Any UI.
- Setting GitHub secrets or deploying.

Each one of those, if it lands, goes in its own spec.
