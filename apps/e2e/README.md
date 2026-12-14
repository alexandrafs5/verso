# @verso/e2e

Playwright browser tests for the whole running app (web + API + Postgres + Mailpit).

```bash
docker compose up -d      # Postgres and Mailpit must be running
pnpm test:e2e             # from the repo root; starts everything it needs
pnpm --filter @verso/e2e test:e2e:ui   # interactive mode
pnpm --filter @verso/e2e report        # open the last HTML report
```

Set `E2E_PROD=1` to run on the production build, as CI does: the API is compiled and started with `start`,
and the web runs `next build` and `next start` (build output in `apps/web/.next-e2e`). The API keeps
`NODE_ENV=development`, because production refuses SMTP and the fake catalog.

```powershell
$env:E2E_PROD = '1'; pnpm test:e2e; Remove-Item Env:E2E_PROD
```

## How it runs

`playwright.config.ts` starts three servers on their own ports, so `pnpm dev` can keep running:

| Server                | Port | Notes                                                                        |
| --------------------- | ---- | ---------------------------------------------------------------------------- |
| Fake Open Library     | 4199 | `support/fake-open-library.mjs`. Fixtures plus synthetic books. No network.  |
| API                   | 4101 | Database `verso_e2e` (created on first run). Mail goes to Mailpit.           |
| Web (`next dev`)      | 3100 | Build output in `apps/web/.next-e2e`.                                        |

- The API reads `OPEN_LIBRARY_BASE_URL` (test only, refused in production) to talk to the fake catalog, and `WIKIMEDIA_BASE_URL` for the fake Wikidata and Wikipedia served by the same process.
- Every test creates its own user (`support/users.ts`): account over the API, verification link read from Mailpit, onboarding completed. Nothing resets the database; drop `verso_e2e` yourself to start clean, or set `E2E_DATABASE_URL` to a new database whose name ends in `_e2e`. Old data piles up and can fail list tests (the admin queue).
- The `chromium` project runs desktop. Files named `*.mobile.spec.ts` run in the `mobile` project (Pixel 7).
- Tests marked `test.fail()` document a known defect. They start failing the run once the defect is fixed: remove the marker then.

## Variables

All are optional and read by the test stack only.

| Variable           | Default                                              | Notes                                                        |
| ------------------ | ---------------------------------------------------- | ------------------------------------------------------------ |
| `E2E_PROD`         | unset                                                | `1` runs on the production build                             |
| `E2E_DATABASE_URL` | `postgresql://verso:verso@localhost:5432/verso_e2e`  | The database name must end in `_e2e`                         |
| `E2E_SMTP_URL`     | `smtp://localhost:1025`                              | Where the API sends mail                                     |
| `MAILPIT_URL`      | `http://localhost:8025`                              | Where the tests read mail                                    |
| `OL_PORT`          | `4199`                                               | Set by the Playwright config for the fake Open Library       |
| `NEXT_DIST_DIR`    | `.next`                                              | Set by the Playwright config to `.next-e2e`                  |

## Landing screenshots

`pnpm --filter @verso/e2e capture:landing` seeds a sample library on the same stack and rewrites the eight PNGs in `apps/web/src/features/landing/screenshots/`. Run it after a visible change to the Library or the book page. It is not part of `pnpm test:e2e`.

## README screenshots

`pnpm --filter @verso/e2e capture:readme` seeds a fictional reader on the same stack and rewrites the six PNGs in `docs/screenshots/`. Run it after a visible change to Home, Library, the book page, Stats or the profile.
