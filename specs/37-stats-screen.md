# SPEC 37 — Stats screen (M7.2)

> **Status:** Implemented
> **Depends on:** SPEC 03, SPEC 05, SPEC 18, SPEC 30, SPEC 36
> **Date:** 2026-12-10
> **Objective:** Show the reader's stats for a chosen period on the `/stats` screen.

## Scope

**In:**

- The `/stats` route (S10) in `apps/web`, in a new `features/stats` folder.
- Period selector: Year, Month, Custom range, All time.
- Headline numbers, yearly goal, charts, top authors, genres, records and helper text.
- Recharts as a new dependency of `apps/web`, styled with tokens.
- English and Spanish strings under `stats` in `packages/i18n`.
- Unit and Playwright tests.
- Docs: `docs/DESIGN.md` (S10), `ROADMAP.md` tick.

**Out of scope (for future specs):**

- The reading calendar heatmap (M7.3).
- Wrapped cards (F2).
- Any API, shared schema or database change.

## Data model

No new data. The screen reads two endpoints of SPEC 36 through `lib/api-client.ts`:

- `GET /v1/me/stats` (`statsResponseSchema`).
- `GET /v1/me/stats/calendar?year=` (`calendarResponseSchema`), only for daily bars.

The period lives in the URL, so a reload and Back keep it:

```text
/stats                                      current year (default)
/stats?period=year&year=2025
/stats?period=month&month=2026-03
/stats?period=custom&from=2026-01-10&to=2026-02-20
/stats?period=all
```

An unknown or invalid parameter value falls back to the default of that parameter.

New query keys in `lib/query-keys.ts`: `stats(from, to)` and `statsCalendar(year)`.

## Behavior

### Period selector

- Four options in a segmented control: Year, Month, Custom range, All time. It is a radio group.
- Year: a year dropdown. It sends 1 January to 31 December.
- Month: a month dropdown and a year dropdown. The current month is preselected.
- Years run from the first year with data to the current year, without gaps. The first year comes from `months` and `booksPerYear` of the all-time response.
- Custom range: two native date inputs, "From" and "To". Both default to 1 January of this year and today. Neither accepts a date after today.
- An empty date, or "From" after "To", shows an inline error and sends no request. The last results are hidden.
- All time sends no dates.

### Content

- **Headline numbers:** books finished, pages read, pages per day, longest streak. A null average shows "—". Inter with tabular figures, formatted in the active locale.
- **Yearly goal:** only for the Year period, from `goal`. "N of M books" with a progress bar. Without a target, a "Set a goal" link for the current year, and no card for another year.
- **Pages chart (bars, wine):**
  - Month, and custom ranges up to 62 days: pages per day, from the calendar endpoint. A range over two years makes two calendar requests. Days without data are zero bars.
  - Longer ranges, Year and All time: pages per month, from `months`.
- **Books per year (bars, wine):** All time only.
- **Reading pace (line, tobacco):** pages per day for each month, from `months[].avgPagesPerDay`. Shown only when `months` has 2 or more entries. A month without sessions is zero. Months after the current one are left out, here and in the monthly bars.
- **Genres (horizontal bars, tobacco):** top 8. The label is `genres.<slug>` in the active locale, or `name` for an unknown slug.
- **Top authors:** ranked list with name, book count and up to 3 cover thumbnails. The name links to the author page.
- **Records:** longest book (pages), fastest read (pages/day), highest rated (rating in the reader's scale). A title links to `/library/{userBookId}`, and is plain text when that is null. A null record shows "—" with its label.
- **Helper text:** "Abandoned books don't count." For a dated period with `unknownDateBooks` above 0: "N books with unknown dates count in All time only."

Month and day labels are short and follow the locale. Axes are thin, with few ticks. Each chart has a tooltip with the exact value.

### States

- **Loading:** skeleton of the header, four tiles and two panels. Changing the period shows the skeleton below the selector, which stays usable.
- **Empty (new user):** the all-time response has 0 books finished and 0 days read. The page shows the title "Stats", "Your stats appear after your first session", a short description and "Go to library". No selector.
- **Empty period:** the selector and headline numbers stay. "No reading in this period" replaces the charts, authors, genres and records that have no data. A panel without data never draws an empty chart.
- **Error:** `ErrorState` with Retry. It covers the stats and the calendar requests.

### Layout

- Desktop: four headline tiles in a row, then panels in two columns (wider chart column).
- Below 1024px: panels in one column. Below 768px: headline tiles in two columns.
- No horizontal page scroll at any width, in English or Spanish.

### Accessibility

- Each panel is a section with a heading.
- Each chart has a visually hidden data table with the same values. The drawing is hidden from screen readers.
- Chart animation is off with reduced motion.

## Implementation plan

1. `features/stats`: pure period logic (URL parsing, ranges, year list, daily bar filling) with unit tests.
2. `/stats` route with the period selector, headline numbers, goal card, and the loading, empty and error states. Strings in both languages.
3. Add `recharts`. Pages chart (monthly and daily), books per year and pace line, each with its hidden table.
4. Genres, top authors, records and helper text.
5. Docs: DESIGN S10 "Built in SPEC 37" paragraph, ROADMAP tick.
6. `e2e`: screen cases in `apps/e2e/tests/stats.spec.ts`, new `stats.mobile.spec.ts`, stats scans in `a11y.spec.ts`.

## Acceptance criteria

- [x] The "Stats" link in the top bar and tab bar opens `/stats` with the current year.
- [x] A logged session and a finished book show in the headline numbers, goal, pages chart, authors and records.
- [x] Year, Month, Custom range and All time each request the right dates and survive a reload.
- [x] A month shows daily bars, a year shows monthly bars, All time shows books per year.
- [x] "From" after "To" shows an inline error.
- [x] A new user sees "Your stats appear after your first session".
- [x] A period without reading shows "No reading in this period".
- [x] A failed request shows the error state, and Retry recovers.
- [x] An anonymous visitor to `/stats` is sent to sign in.
- [x] A second user sees none of the first user's data on `/stats`.
- [x] The screen has Spanish text when the language is Spanish.
- [x] No raw hex and no hardcoded user-facing string in `features/stats`.
- [x] `stats.spec.ts`, `stats.mobile.spec.ts` and the new `a11y.spec.ts` scans (light and dark) pass.
- [x] `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` pass.

### UI states: Stats screen

- [x] **Normal:** all panels with real data.
- [x] **Loading:** skeleton, no layout jump.
- [x] **Empty:** new user, and period without data.
- [x] **Error:** message and Retry.
- [x] **Light theme:** all states use tokens and are legible.
- [x] **Dark theme:** all states use tokens and are legible.
- [x] **Mobile:** no horizontal scroll at phone width.
- [x] **Desktop:** two-column panels at 1200px.

## Decisions

- **Yes:** any month can be picked. (User decision.)
- **Yes:** daily bars for a month and ranges up to 62 days. (User decision.)
- **Yes:** the pace line is pages per day per month, shown from 2 months. (User decision.)
- **Yes:** period in the URL, so Back from a book returns to the same view.
- **Yes:** the screen also reads the all-time stats, to detect a new user and list the years. Both are cached.
- **Yes:** `recharts`, the chart library named in ARCHITECTURE §10, for all charts including genres.
- **Yes:** tobacco for the pace line, because brass has too little contrast on light surfaces.
- **No:** weekly bars, as the prototype draws for long ranges. Months are enough above 62 days.

## Risks

| Risk | Mitigation |
| --- | --- |
| Recharts needs a measured size and renders nothing in a zero-width box | Fixed chart height and responsive width; e2e checks that bars exist |
| Many months in All time make crowded axes | Recharts skips overlapping ticks |

## What is **not** in this spec

- The reading calendar heatmap (M7.3).
- Wrapped (F2).
- API or database changes.
