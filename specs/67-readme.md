# SPEC 67 — README for recruiters

> **Status:** Implemented
> **Depends on:** SPEC 58, SPEC 66
> **Date:** 2026-12-14
> **Objective:** Replace the one-line README with a page that shows a recruiter what Verso is, how it is built and how to run it (ROADMAP M12.6).

## Why this spec exists

The repository is public and is a portfolio project.
The README is the first page a reader sees, and today it holds one sentence.
"README published" is the last condition of F1.

## Scope

**In:**

- **`README.md`**, in English, with these sections in this order:
  1. Title, one-paragraph pitch, CI badge.
  2. Live demo: `https://verso-books.vercel.app`, with a note that the first request can take about a minute on free hosting.
  3. Screenshots.
  4. Features, F1 only.
  5. Architecture: one Mermaid diagram of what runs today, plus a short text on the layering and the access control. The diagram has no service worker and no Web Push.
  6. Stack, as a short table.
  7. Run it locally: requirements, environment files, Docker, install, migrate, seed, dev.
  8. Tests and CI.
  9. Decisions: every ADR in `docs/adr/`, each with a link.
  10. Links to `ARCHITECTURE.md`, `docs/DESIGN.md`, `ROADMAP.md`, `docs/DEPLOY.md` and `specs/`, and one line on the spec-driven workflow with AI assistance.
- **Screenshot script.** `apps/e2e/capture/readme.spec.ts` seeds a fictional reader on the e2e stack and writes PNGs to `docs/screenshots/`: Home, Library, book page, Stats and Profile in light theme, and Home in dark theme. All in English, at 1280 × 800.
- **Scripts.** `capture:readme` is new. `capture:landing` runs the landing file only, so one capture does not rewrite the other images.
- **Documents.** `apps/e2e/README.md` describes the new script. ROADMAP M12.6 is ticked. The CLAUDE.md status says that F1 is complete.

**Out of scope:**

- A license file.
- A demo account.
- F1.5.
- Spanish README.
- Changes to the app, its copy or the landing screenshots.
- The release from `develop` to `main`. The human asks for it and merges it.

## Data model

This feature introduces no new data structures, no migration and no dependency.

## Implementation plan

1. `apps/e2e/capture/readme.spec.ts`, the two package scripts and `apps/e2e/README.md`. Run `capture:readme` and check each PNG.
2. `README.md`. Check the run steps against a fresh clone of the branch, with its own database.
3. `e2e`: N/A (no UI).
4. Tick ROADMAP M12.6 and update the CLAUDE.md status.

## Acceptance criteria

- [x] `README.md` has the ten sections of the scope, in order.
- [x] `pnpm --filter @verso/e2e capture:readme` writes six PNGs to `docs/screenshots/`, and the README shows all of them.
- [x] No screenshot shows an error state, a skeleton, the Next.js indicator or the test wording of the fake catalog.
- [x] No screenshot and no README line holds real user data or a secret.
- [x] Every relative link in the README points to a file in the repository.
- [x] The Mermaid diagram renders on GitHub.
- [x] The run steps work on a fresh clone.
- [x] `pnpm lint && pnpm typecheck && pnpm test` pass, and the CI jobs are green.

## Decisions

- **Yes:** a capture script. The pictures can be made again after a visible change.
- **No:** reuse of the landing images only. They show two screens.
- **Yes:** images in `docs/screenshots/`. They are documentation, not part of the web app.
- **Yes:** link to the live app. Visitors create their own account.
- **No:** a demo account. Its password would be public.
- **No:** a license. All rights stay reserved.
- **No e2e: no UI.** The capture script is a tool, not a test.

## Risks

| Risk | Mitigation |
| --- | --- |
| Screenshots go out of date | The script makes them again |
| Seeded data makes the Stats page look empty | Seed finished books and sessions over several months |

## What is **not** in this spec

- A license, a demo account, a Spanish README, F1.5 and app changes.
