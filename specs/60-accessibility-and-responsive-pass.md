# SPEC 60 — Accessibility and responsive pass

> **Status:** Implemented
> **Depends on:** SPEC 05, SPEC 23, SPEC 56, SPEC 58, SPEC 59
> **Date:** 2026-12-12
> **Objective:** Close the known WCAG 2.1 AA and responsive defects on every screen (ROADMAP M12.3).

## Why this spec exists

`apps/e2e` already scans most screens with axe.
An audit on 2026-12-12 at 320, 390, 768 and 1280 px found the defects that axe does not report.
This spec fixes that list and adds tests that keep it fixed.

## Scope

**In:**

- **Page titles.** Every route sets a translated `<title>`, "{page} · Verso". Book detail, work, author and series pages use the name of the book, author or series once the data loads, and the section name until then. Landing and public profile keep their current titles.
- **Skip link.** "Skip to content" is the first Tab stop on every screen with a navigation bar or header: signed-in shell, landing and public profile. It is visible only on focus and moves focus to `main`. On `/search` the focus starts in the search field, so the link is first in the page order only.
- **Not found.** A translated `app/not-found.tsx` with a `main` landmark, one `h1` and a link to `/home` (signed in) or `/` (visitor).
- **Focus.** "Create tag" returns focus to the name field when clicked.
- **Touch targets.** At least 44 px on every coarse pointer, at any width. Mouse users keep the compact desktop sizes. Known places:
  - Shared `Button`, `Input` and native `select` sizes (40 px and 32 px from `md` up).
  - Links: header logo on the landing, book and goal links on Home, genre chips on book detail, "Go to my book" on the work page.
  - Book detail: "Remove tag" (20 px) and "Add tag" (28 px).
  - Manual book form: genre chips (36 px), "Add author".
  - Settings → Tags: color button, name input, "Delete".
  - Profile: follower and following counts. Notifications: "Mark all as read".
  - Library status tab "All" (34 px wide). Settings navigation links narrower than 44 px.
- **Reflow (320 px).** No horizontal scroll on any screen. Known: `/notifications` overflows by 17 px.
- **Contrast.** Re-check the two flaky findings (import "Keep as manual book", finish-dialog toast) with 20 repeated scans each. Change a token or style only if a finding reproduces on a settled page.
- **Coverage.** Axe scans for screens that had none: not-found, series, author, reset-password, verify-email. Title, touch and reflow checks on every route. Skip link check on every route with a header.

**Out of scope:**

- Stats calendar cell size. The cells stay 14 px (dense grid, reachable by keyboard).
- WCAG 2.2 and AAA rules.
- The `label-content-name-mismatch` finding on the avatar button. It is an experimental axe rule.
- Manual screen reader testing. It is a hand test.
- The CI job (M12.4).

## Data model

This feature introduces no new data structures.
It adds message keys for titles, the skip link and the not-found page in `packages/i18n` (en, es).

## Screen behaviour

- Titles come from `generateMetadata` in each route file. Pages with a dynamic name update `document.title` on the client.
- The skip link sits before the header. Its target `main` has `id="content"` and `tabIndex={-1}`.
- Touch sizing uses Tailwind pointer variants. A compact size applies only with a fine pointer.

## Implementation plan

1. Page titles: message keys, static metadata per route, a small hook for dynamic names, unit test for the title format. Remove `test.fail()` from the title test.
2. Skip link and `main` targets in the shell, landing and public profile.
3. Translated not-found page.
4. Tag create focus fix with a unit test. Remove `test.fail()` in `tags.spec.ts`.
5. Touch targets in shared `ui` and `verso` components.
6. Touch targets in feature screens.
7. Notifications overflow at 320 px, then any other overflow found by the new reflow test.
8. Contrast re-check of the two flaky findings.
9. `e2e`: update `a11y.spec.ts`, add `a11y.mobile.spec.ts` (touch targets at 390 and 768 px with touch, no overflow at 320 px, all routes). Tick M12.3 in `ROADMAP.md`.

## Acceptance criteria

- [x] Every route has a non-empty title in the current language.
- [x] A book, work, author and series page title contains the name.
- [x] The first Tab on a signed-in screen, the landing and a public profile focuses "Skip to content" (except `/search`, which focuses its field); Enter moves focus to `main`.
- [x] An unknown URL shows the translated not-found page in English and Spanish.
- [x] Clicking "Create tag" leaves focus in the name field.
- [x] With a touch pointer at 390 and 768 px, every control outside the stats calendar and inline text links is at least 44 × 44 px.
- [x] No route scrolls horizontally at 320 px.
- [x] Axe reports no WCAG 2.1 A or AA violation on any scanned screen, light and dark.
- [x] `apps/e2e/tests/a11y.spec.ts`, `a11y.mobile.spec.ts` and `tags.spec.ts` pass with no `test.fail()`.

### UI states: not-found page

- [x] **Normal:** heading, one line and a link.
- [x] **Loading:** N/A, no data; the link appears once the session is known.
- [x] **Empty:** N/A, no data.
- [x] **Error:** N/A, this page is itself the error state.
- [x] **Light theme:** tokens only.
- [x] **Dark theme:** tokens only.
- [x] **Mobile:** no horizontal scroll at 320 px.
- [x] **Desktop:** centered within the content width.

Other screens change size and focus only. Their states stay as they are.

## Decisions

- **Yes:** 44 px follows the pointer type, not the width. Tablets are touch devices and mouse users keep the designed density.
- **No:** 44 px below 1200 px. It changes the desktop layout in a narrow window for no touch user.
- **Yes:** real names in titles. They tell browser tabs apart.
- **Yes:** skip link and translated 404. Both are cheap and user-visible.
- **Yes:** on the landing the skip target is the hero content, not `main`. The header is part of the hero, inside `main`.
- **Yes:** `/search` keeps the focus in its field. The skip link is still first in the page order.
- **Yes:** the pointer rule replaces the width rule of SPEC 16 ("32px from 768px").
- **No:** bigger calendar cells. A year of 44 px cells does not fit a screen.

## Risks

| Risk                                                        | Mitigation                                                   |
| ----------------------------------------------------------- | ------------------------------------------------------------ |
| Taller controls break a tablet layout                       | The mobile test checks overflow. Hand check on a real tablet |
| Next.js metadata overwrites a client title after navigation | The e2e test reads the title after client-side navigation    |
| Landing screenshots drift                                   | Sizes do not change with a fine pointer                      |

## What is **not** in this spec

- Stats calendar cell size.
- WCAG 2.2 and AAA.
- CI (M12.4), deploy (M12.5), README (M12.6).
