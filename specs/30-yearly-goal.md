# SPEC 30 — Yearly goal: GET endpoint and Settings section (M5.6)

> **Status:** Implemented
> **Depends on:** SPEC 11, SPEC 23, SPEC 24, SPEC 29
> **Date:** 2026-12-09
> **Objective:** Add `GET /v1/me/goals/{year}` and the Yearly goal section of Settings (S13) so a reader can set or change this year's goal, and point the Home "Set a yearly goal" link at it.

## Why this spec exists

`PUT /v1/me/goals/{year}` and the `YearlyGoal` table came with onboarding (SPEC 11). Home (SPEC 29) shows the goal but its "Set a yearly goal" link goes to `/settings`, which lands on Tags. The reader has no place to change a goal after onboarding. This spec closes that loop.

## Scope

**In:**

- `GET /v1/me/goals/{year}`: the goal for that year plus how many books are finished in it.
- Shared schema `goalStatusSchema` in `packages/shared/src/me.ts`.
- S13 section "Yearly goal" at `/settings/goal`: big number input, hint line, "Save goal", added to the Settings sub-navigation.
- Home `GoalCard` link goes to `/settings/goal`.
- Cache refresh: saving a goal refreshes the goal query and Home.
- Onboarding step 6 prefill is **not** done here (see Out).
- Edition dialog (S4) fix, added at the user's request: with many editions the dialog grows and "Confirm" sits at the very bottom. The edition list scrolls inside the dialog; the header, the conversion note and the footer (Cancel, Confirm) stay visible.
- i18n (EN and ES), unit, component, integration and e2e tests, docs (DESIGN S13, ARCHITECTURE §8 row, ROADMAP tick).

**Out of scope (for future specs):**

- Choosing the next year in the UI. The screen edits the current year only (the API still accepts next year for onboarding).
- Removing a goal (no `DELETE`). A goal can be changed, not cleared.
- Prefilling onboarding step 6 from `GET`.
- Past years, goal history, "Your year in reading" (M7, F2+).
- Any new table or migration.

## Data model

This feature introduces no new tables. It reads `YearlyGoal` (SPEC 11), `ReadingService.finishedBetween` and `User.timeZone` (SPEC 29).

Shared schema:

```ts
goalStatusSchema = {
  year: int,
  targetBooks: int | null,   // null when no goal is set for that year
  finished: int,             // FINISHED readings dated in that year, rereads counted, archived books included
}
```

`PUT` keeps answering `goalSchema` (`year`, `targetBooks`); it does not change.

## Behavior

- **Endpoint.** `GET /v1/me/goals/{year}`: 200 with `goalStatusSchema`; 401 without a session; 400 `GOAL_YEAR_INVALID` for a year other than the current or next one in the user's time zone (same rule as `PUT`); 400 `VALIDATION_ERROR` for a malformed year. No goal is a normal state: 200 with `targetBooks: null`. It never reads another user's goal (the user id comes from the session).
- **Module.** The endpoint lives in the `library` module (ARCHITECTURE §7 lists goals there), next to `HomeService`, because it needs both `UsersService.goalTarget` and `ReadingService.finishedBetween`. `finished` uses the same rule as the Home goal card, so the two never disagree. `PUT` stays in the users controller.
- **Screen.** `/settings/goal`, heading "Yearly goal", subtitle "Books you want to finish in {year}. Abandoned books don't count." ({year} is the current year in the user's time zone). A large number input (52px, tabular numbers, brass underline) with the unit "books", a hint line and a "Save goal" button, as in `docs/design`.
- **Input.** Starts with the saved target, or empty. Integer 1 to 999 (the `upsertGoalSchema`); anything else shows an inline error and blocks saving.
- **Hint line.** Under the number, from the draft value `g` and `finished`:
  - empty: "Enter a number of books"; invalid: "Enter a whole number from 1 to 999.";
  - `g <= finished`: "You've already read {finished} books this year." (singular for 1);
  - otherwise: "{g − finished} more to go · about one every {d} days until December 31", where `d = max(1, round(daysLeft / (g − finished)))` and `daysLeft` is the days from today to 31 December in the user's time zone.
- **Save.** `PUT /v1/me/goals/{year}`. On success a toast "Goal updated", the saved value stays, and the goal query and Home refresh. On failure the draft stays and a translated inline error shows. The button is disabled while saving or when the draft equals the saved value.
- **Edition dialog.** `EditionSelectorDialog` limits its height to the viewport (`max-h` with `dvh`). The language chips and the list share one scrollable area; title, conversion note and the Cancel and Confirm footer never scroll away. With few editions nothing changes. Tab order stays chips, list, Cancel, Confirm.
- **Navigation.** "Yearly goal" joins the Settings sub-navigation after Tags and before Data (DESIGN order is Tags, Yearly goal, Data). `/settings` still opens Tags. Home `GoalCard` links to `/settings/goal`.

### UI states: S13 Yearly goal

- **Normal:** number, hint, Save as above.
- **Loading:** skeleton of the number and hint; Save disabled.
- **Empty:** no goal yet: empty input, hint "Enter a number of books", Save disabled until a valid number.
- **Error:** loading fails: message with Retry. Saving fails: inline error, draft kept.
- **Light and dark:** tokens only, no raw hex, no emojis.
- **Mobile and desktop:** sub-navigation as top tabs on a phone; the input and button stack with no horizontal scroll.
- **Accessibility:** the input has the label "Books this year"; the hint is `aria-live="polite"`; the inline error is tied to the input with `aria-describedby`; focus ring on all controls; reduced motion respected.

## Implementation plan

1. Shared: `goalStatusSchema` and type in `packages/shared/src/me.ts`, exported; unit tests (null target, bounds).
2. Web, pure with unit tests: `goalHint` and `daysLeftInYear` in `apps/web/src/features/goal/goal-hint.ts` (day 1, 30 and 31 December, one book left, large targets). The API sends no pace, so it needs no domain class (changed at review).
3. API: `GoalsService.get(user, year)` and `GET /v1/me/goals/:year` in the library module; integration tests: 401, no goal (null), goal set, `finished` counts rereads and ignores undated and other users' readings, year outside current and next (400), malformed year (400), time-zone year edge, another user's goal never shown.
4. i18n: EN and ES keys for the section, hint variants, toast, errors, nav label. Parity test passes.
5. Web data layer in `apps/web/src/features/goal/`: `use-goal` (query), `use-save-goal` (mutation), query keys; saving refreshes the goal key and Home. Unit tests.
6. Screen: route `/settings/goal`, `GoalSettings` with number input, hint, Save, skeleton and error; nav item in `SettingsShell`; `GoalCard` link. Open the prototype Settings → Yearly goal and compare side by side (light, dark, 390px, desktop); fix every difference. Component tests; update `SettingsShell.test.tsx` and `HomeContent.test.tsx`.
7. Edition dialog: scrollable list area with fixed footer in `EditionSelectorDialog.tsx`; compare with the prototype dialog (light, dark, 390px, desktop); component test for the scroll container.
8. `e2e`: `apps/e2e/tests/goal-settings.spec.ts`; a case with many editions (data in `support/fake-open-library.mjs`) in the existing edition e2e checking Confirm is visible without scrolling the page; adjust the Home e2e that follows the "Set a yearly goal" link; axe scan of `/settings/goal` (light and dark) in `tests/a11y.spec.ts`; mobile case in `responsive.mobile.spec.ts`. Docs: DESIGN S13 item 6, ARCHITECTURE §8 row for `GET`, ROADMAP tick.

## Acceptance criteria

- [x] `GET /v1/me/goals/{year}` returns `year`, `targetBooks` and `finished` for the current year, and 401 without a session.
- [x] With no goal it returns 200 with `targetBooks: null`.
- [x] `finished` counts finished readings dated in that year in the user's time zone, counts a reread twice, and ignores a reading with no finish date; it equals Home's `goal.finished`.
- [x] A year other than the current or next one returns 400 `GOAL_YEAR_INVALID`; a malformed year returns 400 `VALIDATION_ERROR`.
- [x] Another user's goal and readings never appear.
- [x] `goalHint` and `daysLeftInYear` give the right `d` on day 1, on 30 December, with one book left and with a large target, counting from today in the user's time zone.
- [x] `/settings/goal` shows the saved target in the input, or an empty input without a goal.
- [x] The hint line matches the three cases above and updates while typing.
- [x] A value outside 1 to 999 or not an integer shows an inline error and Save stays disabled.
- [x] Saving shows "Goal updated", persists after reload, and Home shows the new target without a reload.
- [x] A failing save keeps the draft and shows an inline error.
- [x] "Yearly goal" is in the Settings sub-navigation between Tags and Data; `/settings` still opens Tags.
- [x] Home "Set a yearly goal" opens `/settings/goal`.
- [x] Spanish copy shows with locale `es`; EN and ES keys match.
- [x] Keyboard only: reach the input and Save, submit with Enter.
- [x] The screen matches the prototype (light, dark, 390px, desktop) or each difference is listed in the PR under "Design decisions".
- [x] In the edition dialog with 30 or more editions, Cancel and Confirm are visible without scrolling at 390px and at desktop height; the list scrolls inside the dialog; with 2 editions the dialog looks as before.
- [x] `apps/e2e/tests/goal-settings.spec.ts` passes (no goal, set, change, hint cases, invalid value, Home link and Home refresh, a second user's isolation, unauthenticated visit, Spanish); axe scan clean in light and dark; mobile case passes.
- [x] `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` pass.

### UI states: S13 Yearly goal

- [x] **Normal:** renders with saved target and all elements present.
- [x] **Loading:** skeleton, Save disabled.
- [x] **Empty:** no goal: empty input, Save disabled.
- [x] **Error:** load error with Retry; save error inline.
- [x] **Light theme:** all states legible, tokens only.
- [x] **Dark theme:** all states legible, tokens only.
- [x] **Mobile:** all states work at phone width, no horizontal scroll.
- [x] **Desktop:** all states work at desktop width.

## Verification

Run `docker compose up -d` first. Then `pnpm --filter @verso/shared test` (step 1), `pnpm --filter api test` (steps 2 and 3), `pnpm --filter @verso/i18n test` (step 4), `pnpm --filter web test` (steps 5 to 7), `pnpm --filter @verso/e2e exec playwright test tests/goal-settings.spec.ts` (step 8) and finally `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e`.

## Decisions

- **Yes:** `GET` with no goal answers 200 and `targetBooks: null`, not 404. No goal is a normal state. (User decision.)
- **Yes:** `GET` also returns `finished`, so the hint line matches the prototype and Home. (User decision.)
- **Yes:** the screen edits the current year only. Matches the prototype. (User decision.)
- **Yes:** Home links to `/settings/goal`. (User decision.)
- **Yes:** `GET` lives in the library module, `PUT` stays in the users module. `GET` needs the reading count; users must not depend on reading. (Claude proposal; not asked.)
- **Yes:** the pace in the hint uses real days left in the year, not the prototype's constant 42. The prototype text is the model; its arithmetic is a mock. (Claude proposal; not asked.)
- **Yes:** `GOAL_YEAR_INVALID` applies to `GET` too, the same rule as `PUT`, so the API has one year rule.
- **Yes:** the edition dialog fix rides in this PR although it is not M5.6. Small, UI only. (User decision.)
- **No:** `DELETE` of a goal and a next-year toggle. Neither is in the prototype.

## Risks

| Risk | Mitigation |
| --- | --- |
| `finished` differs from Home's count | Both call `ReadingService.finishedBetween` with the same range; an integration test compares them. |
| Year edge: browser and account time zones differ | The page takes today from the user's time zone setting (`/v1/me`), the same zone the API checks the year against. |
| Existing tests expect the `/settings` link | Update them in step 6 and 7 and list them in the PR. |

## What is **not** in this spec

- Next-year choice, deleting a goal, onboarding prefill, past years.
- Any new table or migration.
