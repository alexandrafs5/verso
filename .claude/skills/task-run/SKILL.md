---
name: task-run
description: Run a ROADMAP task (or a whole milestone) end to end: preflight, spec, spec-impl with one commit per step, Playwright e2e tests, task-close and PR. Keeps going without pauses until it finishes, or until it has a problem, a question or needs the human. Use instead of calling the four skills by hand.
argument-hint: <ROADMAP task id (M4.7) or milestone (M5)>
disable-model-invocation: true
allowed-tools: Read, Glob, Grep, Edit, Write, Agent, AskUserQuestion, Bash(git status:*), Bash(git branch:*), Bash(git checkout:*), Bash(git diff:*), Bash(git log:*), Bash(git add:*), Bash(git commit:*), Bash(git push:*), Bash(pnpm:*), Bash(npx playwright:*), Bash(docker compose ps:*), Bash(docker ps:*), Bash(gh pr create:*), Bash(gh pr view:*), Bash(ls:*), Bash(cat:*), Bash(date:*)
---

# /task-run — Preflight, spec, implement, test in the browser, close

Argument: `$ARGUMENTS`. A task id (`M4.7`) runs one task. A milestone (`M5`) runs every unticked task of it, in ROADMAP order. If empty, ask and stop.

This skill chains four existing skills. Do not duplicate their rules and do not call them (they are user-only). Read each file when you reach its phase and follow it, with the overrides below. The overrides win on any conflict.

| Phase | File to follow |
| --- | --- |
| 1 Preflight | `.claude/skills/preflight/SKILL.md` |
| 2 Spec | `~/.claude/skills/spec/SKILL.md` and its `template.md` |
| 3 Implement | `~/.claude/skills/spec-impl/SKILL.md` |
| 4 Close | `.claude/skills/task-close/SKILL.md` |

Invoking `/task-run` is the human's approval to commit, push the task branch and open the PR, for each task in the run. It is no approval for anything else.

## Overrides

**Flow.** Never pause between steps to ask "shall I continue". Run straight through. Stop only on a **stop condition** (below).

**Human gate, kept.** The spec starts as `Draft`. The human sets it to `Approved`. Never edit that status yourself, never write "Approved". After saving a spec, stop and ask the human to re-read it and approve; when they say so, check the file really says `Approved`, then continue. This is the one planned pause per task.

**Commits.** spec-impl says "never commit". Here the opposite: commit after every plan step, as soon as lint and typecheck pass and the step's tests pass.
- Stage only that step's files. Never `git add -A`, never `.env` or secrets.
- Conventional commit in English, task id in the subject: `feat: add X (M4.7)`. First commit of the branch is `docs: add SPEC NN (M4.7)` with the spec file. Add the attribution lines the session requires.
- Never amend, never force-push, never push to `develop` or `main`.

**Branch.** Follow spec-impl Phase 3 naming (`feat/<task-id>-short-name`), cut from `develop`. The dirty-tree check allows exactly two dirty paths: the new spec file and `specs/.spec-config.yml`. Any other dirty file is a stop condition.

**Playwright when there is UI.** A task with no UI change (no change in `apps/web`, `packages/i18n` or `packages/shared` copy, and no API behavior a screen or `page.request` can reach: pure domain classes, unit-tested helpers, docs, internal wiring) ships no e2e and runs no e2e, not even the full suite. Say so in the spec's decisions (`No e2e: no UI`), set the `e2e` plan step to `N/A`, and list it in the final report. Every other task ships browser tests in `apps/e2e` (see `apps/e2e/README.md` and read two existing specs first for patterns). If `apps/e2e` is missing on `develop`, stop: the e2e suite must be merged first.
- Spec phase: the implementation plan has a last step `e2e`, and the acceptance criteria list the e2e files that must pass. Cover every user-visible criterion: happy path, empty and error states, another user or an anonymous visitor where access matters, and Spanish copy if the task adds strings. New screens also get an axe scan in `tests/a11y.spec.ts` (light and dark) and, if the layout differs, a `*.mobile.spec.ts` case.
- Backend task with an endpoint or visible effect: add e2e through the UI where it shows, else through `page.request` (happy path plus unauthorized and forbidden). Backend with nothing reachable: no e2e (see above).
- Catalog data the test needs goes into `support/fake-open-library.mjs`. Tests never reach the real network. Reuse `support/users.ts` and `support/library-api.ts`; add helpers there, not inline.
- Run the new files with `pnpm --filter @verso/e2e exec playwright test <files>`. While implementing, run only the new and affected files. Do not run the whole suite here (see Close).
- A red test is a finding, not noise. Decide: test wrong, fix the test. App wrong and inside the spec, fix the app. App wrong and outside the spec, mark the test `test.fail()` with a comment and list it in the report. Never skip a test, loosen an assertion or add a retry to get green.
- If the UI change breaks an existing e2e test, update that test in the same step.

**Close.** Run task-close with one addition, only for tasks that ship or touch e2e (UI or reachable API change): the affected e2e files must pass. Affected means the new and changed files plus the files of every screen or endpoint the diff touches. CI runs the whole suite on the PR, so run `pnpm test:e2e` (full) locally only when the change can break any screen: shared UI components or the app shell, auth, `packages/shared`, the database schema or the e2e setup. Run it once, after `pnpm test`, the review agents and any fixes from their findings, and before the commit and PR. If it fails, fix, then rerun only the failed files. Open the PR with `--base develop`, then check its CI: a red check is not done. Do not merge.

**No Python.** Python is not installed on this machine. Never call `python` or `python3`. For scripted edits use the Edit tool, or `node` with a `.cjs` file.

## Milestone mode

1. Ask once with AskUserQuestion how to chain tasks, because `develop` will not have the previous PR yet. Recommend **stacked**: each branch is cut from the previous task branch and its PR targets that branch (GitHub retargets it when the one below merges; the human merges bottom up). The alternative is **one at a time**: stop after each PR until the human merges it.
2. Do Phases 1 and 2 for **all** tasks first (all the questions come up front), save every spec as `Draft`, then stop once so the human approves them all.
3. Then per task: re-read its spec against the code as it now is. If earlier tasks changed an assumption the spec makes, stop and ask. Otherwise run Phases 3 and 4, then move to the next task without pausing.
4. Merging, and any hand test, is the human's. The final report is the milestone report.

## Stop conditions

Stop, say what happened in 3 lines or fewer, and say exactly what you need. Do not work around any of these.
- Documents disagree (ROADMAP, ARCHITECTURE, DESIGN, code), or the task needs an [F2]-[F5] or [Future] feature.
- A spec ambiguity or a decision only the human can make. Ask with AskUserQuestion: 2 to 4 options, recommendation first.
- Something only the human can do: accounts, keys, `.env` values, starting Docker (`docker compose up -d` for Postgres and Mailpit), a manual check.
- A check still fails after two honest fix attempts that address the root cause.
- A review agent returns `MUST FIX` or `BLOCKER`.
- The diff leaves the spec's scope.
- A destructive command is refused (for example Prisma blocks `migrate reset` for agents). Never set `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION` or bypass a guard; ask the human.

When you stop, leave the working tree committed up to the last green step, so `/task-run` can resume: on an existing branch, read `git log` and continue from the first step without a commit.

## Final report

Reply in the user's language, short. Per task: PR link, checks and e2e result (counts), reviewer verdicts, known defects marked `test.fail()`. Then one list, **HAND TESTS**: only what automation cannot cover (real email delivery, real OAuth, visual polish, a real phone, Spanish wording), merged across the tasks of the run. The human tests only that list.
