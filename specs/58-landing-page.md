# SPEC 58 — Landing page and wake-up ping (M12.1)

> **Status:** Implemented
> **Depends on:** SPEC 04 (generated cover), SPEC 09 (wake-up ping hook)
> **Date:** 2026-12-12
> **Objective:** A visitor to `/` sees the Verso landing page, server rendered in English or Spanish, while the API wakes up in the background.

## Scope

**In:**

- Landing page at `/` (DESIGN P1), replacing the health demo page.
- Top bar: wordmark, "Sign in" (ghost) and "Create account" (primary).
- Hero, always dark in both themes: headline, subheadline, "Create account" button, "Sign in" link, and a bookshelf of generated cloth covers with brass shelf lines and warm lamp light.
- A gradient from the hero to the page background.
- Four feature blocks with line icons.
- App preview: framed screenshots of the Library (desktop) and Book detail (phone).
- "Why Verso": three statements.
- Final call to action on a wine background.
- Footer: wordmark, GitHub repository link, copyright year.
- Wake-up ping on load, reusing the existing hook.
- A signed-in visitor is redirected to `/home`.
- Page title and description metadata, EN and ES.
- A script that captures the preview screenshots from the real app.

**Out of scope (for future specs):**

- About, Privacy and Terms pages.
- A live or interactive app preview.
- Open Graph images, `sitemap.xml`, `robots.txt`, structured data.
- A language or theme switcher on the landing page.
- PWA manifest and install banner (F1.5 P1).

## Data model

No new data. No API, Prisma or `packages/shared` change.

New i18n namespace `landing` in `packages/i18n/src/messages/{en,es}.json`. Book titles and author names on the bookshelf are constants and are not translated.

## Design

- **Route.** `apps/web/src/app/(marketing)/page.tsx` is a server component. `apps/web/src/app/page.tsx` is deleted.
- **Components.** They live in `apps/web/src/features/landing/`: `LandingPage`, `LandingHeader`, `Hero`, `Bookshelf`, `Features`, `AppPreview`, `WhyVerso`, `FinalCta`, `LandingFooter`, `LandingSession`.
- **Client code.** Only `LandingSession` runs on the client. It calls `useWakeUpPing()` and redirects to `/home` when `useSession()` returns a user. It renders nothing.
- **Hook.** `use-wake-up-ping.ts` moves from `features/auth/` to `lib/`.
- **Tokens.** Hero colors do not follow the theme. They become new `--landing-*` tokens in `styles/tokens.css`, described in DESIGN's color section. Shadows and radii are tokens too. No raw hex in components.
- **Bookshelf.** Three shelves of spines plus two face-out covers. It is decorative and `aria-hidden`. Sizes are deterministic, so server and client markup match. It never scrolls the page sideways.
- **Motion.** The lamp glow pulses slowly. It stops with `prefers-reduced-motion`.
- **Layout.** One column below 900 px, two columns above. The bookshelf sits under the hero text on narrow screens. Features use 1, 2 or 4 columns. The phone screenshot is hidden below 900 px and the desktop one stays.
- **Screenshots.** Eight PNGs in `apps/web/src/features/landing/screenshots/`: 2 screens × 2 languages × 2 themes. `next/image` serves them with alt text. CSS shows the variant of the current theme.
- **Capture.** `pnpm --filter @verso/e2e capture:landing` starts the e2e stack, seeds one user with sample books (generated covers, no real person's data) and writes the PNGs. It is not part of `pnpm test:e2e`.
- **Copy.** English text comes from DESIGN P1 and `docs/design/Verso Landing.dc.html`. The final call to action adds "Free. Bring your Goodreads history with you."

## Implementation plan

1. Move the wake-up hook to `lib/`. Update the three auth forms.
2. Add the `landing` messages, the tokens and the header, hero, bookshelf and footer. Replace the demo page. Add component tests.
3. Add features, "Why Verso", the final call to action and `LandingSession`. Add component tests.
4. Add the capture script, the eight screenshots and `AppPreview`.
5. Update DESIGN.md (tokens, P1 footer and redirect), ARCHITECTURE.md (§3 ping goes through the `/api/health` rewrite) and ROADMAP.md.
6. `e2e`: add `apps/e2e/tests/landing.spec.ts` and `landing.mobile.spec.ts`, and an axe scan of `/` in `a11y.spec.ts`.

## Acceptance criteria

- [x] `/` returns server-rendered HTML that contains the headline.
- [x] An anonymous visitor sees the header, hero, features, preview, "Why Verso", call to action and footer.
- [x] Both "Create account" buttons open `/sign-up`. Both "Sign in" links open `/sign-in`.
- [x] Loading `/` sends one `GET /api/health`.
- [x] A signed-in user opening `/` ends on `/home`.
- [x] The page shows Spanish copy and Spanish screenshots with the Spanish locale.
- [x] The hero is dark in light and dark themes. The sections below follow the theme. The final call to action and the footer keep fixed colors.
- [x] No horizontal scroll at 390 px.
- [x] The axe scan of `/` passes in light and dark.
- [x] `landing.spec.ts`, `landing.mobile.spec.ts` and `a11y.spec.ts` pass.
- [x] `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` passes.

### UI states

- **Normal:** the page above.
- **Loading:** N/A. The page is static server output and waits for no data.
- **Empty:** N/A. There is no user data.
- **Error:** N/A. The ping and session check fail silently and the page stays as it is.
- **Light/dark:** both, hero always dark.
- **Mobile/tablet/desktop:** all three.

## Decisions

- **Yes:** screenshots, as DESIGN P1 says. **No:** the live prototype iframe of the design export.
- **Yes:** footer with only the GitHub link. **No:** dead About, Privacy and Terms links.
- **Yes:** redirect signed-in users to `/home`, like `/sign-in` does.
- **Yes:** the redirect runs on the client. The page renders at once while the API sleeps. A signed-in user can see the landing for a moment.
- **Yes:** wine final call to action, as in the design export. DESIGN's wine rule now allows it.
- **Yes:** the body follows the theme. **No:** forcing cream in dark mode.
- **Yes:** same-origin `/api/health` for the ping, as SPEC 09 decided.
- **Yes:** hero colors as tokens, so the no-raw-hex rule holds.

## Risks

| Risk | Mitigation |
| --- | --- |
| Screenshots drift from the app | The capture script regenerates all eight with one command. |
| PNGs make the repository and page heavy | `next/image` resizes and lazy loads them. Keep each file under 300 kB. |

## What is **not** in this spec

About, Privacy and Terms pages, live preview, SEO files, switchers and PWA work.
