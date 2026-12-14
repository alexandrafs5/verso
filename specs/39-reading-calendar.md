# SPEC 39 — Reading calendar heatmap (M7.3)

> **Status:** Implemented
> **Depends on:** SPEC 36, SPEC 37, SPEC 38
> **Date:** 2026-12-10
> **Objective:** Show the days the reader read as a heatmap on the `/stats` screen.

## Scope

**In:**

- A "Reading calendar" panel in `apps/web/src/features/stats`.
- Pure calendar logic (range, weeks, shade level) in `features/stats/heatmap.ts`.
- English and Spanish strings under `stats.calendar` in `packages/i18n`.
- Unit and Playwright tests.
- Docs: `docs/DESIGN.md` (S10), `ROADMAP.md` tick.

**Out of scope (for future specs):**

- Any API, shared schema or database change.
- Opening the sessions or books of a day.
- A calendar on Home or on a profile.
- Wrapped cards (F2).

## Data model

No new data. The panel reads `GET /v1/me/stats/calendar?year=` (SPEC 36) through `useCalendarDays` (SPEC 37).

## Behavior

### Days shown

The panel follows the period selector.

| Period | Days shown | Header note |
| --- | --- | --- |
| Year, past | 1 January to 31 December | the year |
| Year, current | 1 January to today | the year |
| All time | the 365 days that end today | "Last 12 months" |
| Month, Custom range | no panel | none |

"Today" is the date in the account time zone.

### Grid

- One column per week, one cell per day, seven rows.
- The top row is Sunday in English and Monday in Spanish.
- Cells before the first day and after the last day are blank.
- A month label sits above the week that holds the first day of that month.
- Short weekday labels sit beside the second, fourth and sixth rows.

### Shades

| Day | Level | Colour |
| --- | --- | --- |
| No session | 0 | `--border` |
| 0 to 19 pages | 1 | `--brass` at 55% |
| 20 to 39 pages | 2 | `--brass` at 70% |
| 40 to 69 pages | 3 | `--brass` at 85% |
| 70 pages or more | 4 | `--brass` |

A session with 0 known pages is level 1. A legend reads "Less", five squares, "More".

### Day details

- The text of a day is "Mar 3, 2026 · 24 pages", "Mar 3, 2026 · No reading" or "Mar 3, 2026 · Read, no pages recorded".
- Hover shows that text in the native tooltip.
- A tap, click or focus selects the day. A line under the grid shows its text. Without a selection the line shows a short hint.
- The selected cell has a visible outline with `--focus-ring`.

### Placement

- A full-width panel between the second panel row (pace, books per year) and the third (authors, records).

### States

- **Hidden:** the shown days hold no session. The panel is left out, as other panels without data are (SPEC 37).
- **Loading:** a skeleton of the panel height. No skeleton when only the first, partial month may hold a session.
- **Error:** `ErrorState` with Retry.

### Layout

- The grid scrolls inside its panel when it is wider than the panel. It opens at the latest day.
- The page has no horizontal scroll at any width.

### Accessibility

- The grid has `role="grid"` and the panel heading as its name.
- Each day cell has its text as its accessible name.
- The grid is one tab stop. Up and Down move one day. Left and Right move one week. Home and End go to the first and last day.
- The first focus lands on the latest day.
- Slots outside the range are empty grid cells, so column positions stay right.
- The line under the grid is hidden from screen readers, because the focused cell already says it.

## Implementation plan

1. `features/stats/heatmap.ts`: calendar range per period, week layout, month labels and shade level, with unit tests.
2. `ReadingCalendar.tsx` with the grid, legend, loading, error and hidden states. Wire it into `StatsBody`. Strings in both languages.
3. Day details: tooltip, selection, detail line and keyboard navigation.
4. Docs: DESIGN S10 "Built in SPEC 39" paragraph, ROADMAP tick.
5. `e2e`: calendar cases in `apps/e2e/tests/stats.spec.ts` and `stats.mobile.spec.ts`, a calendar scan in `a11y.spec.ts`.

## Acceptance criteria

- [x] A logged session colours its day, and the day text shows the date and pages.
- [x] The Year period shows that year. All time shows the last 12 months. Month and Custom range show no calendar.
- [x] A period without sessions shows no calendar.
- [x] Unit tests cover each shade boundary, both week starts and a leap year.
- [x] The arrow keys move the selection, and the grid is one tab stop.
- [x] A tap on a phone shows the day text under the grid.
- [x] A failed calendar request shows the error state, and Retry recovers.
- [x] A second user sees none of the first user's days.
- [x] The panel has Spanish text and Monday as the first row when the language is Spanish.
- [x] No raw hex and no hardcoded user-facing string.
- [x] `stats.spec.ts`, `stats.mobile.spec.ts` and the `a11y.spec.ts` scans (light and dark) pass.
- [x] `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` pass.

### UI states: Reading calendar

- [x] **Normal:** grid, month and weekday labels, legend and detail line.
- [x] **Loading:** skeleton of the panel height.
- [x] **Empty:** N/A as a message: the panel is left out, and SPEC 37 covers the empty screen and period.
- [x] **Error:** `ErrorState` with Retry.
- [x] **Light theme:** theme tokens only.
- [x] **Dark theme:** theme tokens only.
- [x] **Mobile:** scrolls inside the panel, no page scroll.
- [x] **Desktop:** a full year fits in the panel.

## Decisions

- **Yes:** the panel follows the period selector. (User decision.)
- **Yes:** fixed page steps, so a shade means the same in every year. (User decision.)
- **Yes:** the week starts by language. (User decision.)
- **Yes:** a focusable grid with a detail line, for touch and keyboard. (User decision.)
- **Yes:** the native tooltip. No tooltip dependency.
- **No:** a heatmap library. The grid is small, and tokens stay in our hands.
- **No:** a hidden data table as in the other charts. The named grid cells already carry the values.

## Risks

| Risk | Mitigation |
| --- | --- |
| Small cells are hard to tap | A tap on the wrong day is harmless and the line names the day |
| All time needs two calendar requests | Both are cached, and `useCalendarDays` already merges them |

## What is **not** in this spec

- API or database changes.
- Day drill-down into sessions or books.
- Calendars on other screens.
- Wrapped (F2).
