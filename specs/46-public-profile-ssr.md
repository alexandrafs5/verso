# SPEC 46 — Public profile for visitors: SSR and Open Graph image (M8.7)

> **Status:** Implemented
> **Depends on:** SPEC 41, SPEC 42, SPEC 43
> **Date:** 2026-12-11
> **Objective:** Let a visitor with no account open `/u/{username}` of a public profile, server-rendered with link-preview metadata and an Open Graph card, while signed-in readers keep the same URL and screen.

## Why this spec exists

SPEC 42 left `/u/{username}` inside the `(app)` group, which needs a session and a finished onboarding, and it renders only on the client. DESIGN S11 says profile pages are shareable links with good previews, and ARCHITECTURE §1 and §11 promise SSR and an Open Graph image for public profiles. The API already serves visitors (SPEC 41, `OptionalSessionGuard`), so this task is web only. It adds no table and no endpoint.

## Scope

**In:**

- Move the route `/u/[username]` out of `(app)` to `apps/web/src/app/u/[username]/`. The URL does not change.
- A route layout with a frame that adapts to the viewer: a visitor sees a slim top bar (wordmark, "Sign in", "Sign up"); a signed-in reader sees the same shell as every other screen, behind the onboarding gate.
- Server render of the anonymous profile header and the favorites row, so the first HTML holds name, @username, bio, counts and favorite covers.
- `generateMetadata` for the page: title, description, canonical, `og:*` and `twitter:*` tags, `robots` (`noindex` for a private or unknown profile).
- `u/[username]/opengraph-image.tsx`: a cover-style card (1200×630) with the name, @username, books read this year and up to four favorite covers. A private or unknown profile gets a card with name and @username only (unknown: only the wordmark).
- Server 404: an unknown username answers HTTP 404 with the "We could not find this profile" view.
- Visitor behavior on the client: Follow button sends to `/sign-in?next=/u/{username}`; counts are plain text; tabs read the open API.
- Sign-in honors a safe `next` path (email form, Google button, "already signed in" redirect).
- Shared helper to fetch the anonymous header on the server, with a timeout and a safe fallback when the API is asleep.
- Copy in `packages/i18n` (EN and ES), unit tests, e2e `apps/e2e/tests/profile-public.spec.ts` (and one mobile case), a11y scan of the visitor view.
- Docs: `ARCHITECTURE.md` (§11 Open Graph line, web layout tree), `docs/DESIGN.md` (S11 "Built in SPEC 46"), `ROADMAP.md` tick.

**Out of scope (for future specs):**

- Anonymous viewing of any other page (work page, author page, library). Only `/u/{username}`.
- Server-rendering the Library, Reviews and Highlights tabs. They load on the client, as today.
- The marketing landing page (SSR) and its sign-up funnel.
- `sitemap.xml`, `robots.txt` and structured data (JSON-LD).
- Followers and following modals for visitors (counts stay plain text).
- Per-locale OG text chosen by the viewer: the card follows the request locale, like the page.
- A custom serif font in the OG card (see Decisions).
- Caching or ISR of profile pages.

## Data model

This feature introduces no new data structures. It reuses `ProfileHeader` and `ProfileBook` from `packages/shared/src/profiles.ts` (SPEC 41, 42). No migration, no new endpoint.

New web modules:

```ts
// apps/web/src/features/profile/server-profile.ts  (server only, `import 'server-only'` is not added: no new dependency)
export type ServerProfile =
  | { status: 'ok'; header: ProfileHeader }
  | { status: 'not-found' }
  | { status: 'unavailable' }; // timeout, 5xx, network

// React `cache()` so generateMetadata, the page and the OG image share one request per render.
export const getServerProfile: (username: string) => Promise<ServerProfile>;

// apps/web/src/features/auth/safe-next.ts
// Returns the path when it is an in-app path, else null. In-app: starts with a single "/", no "//", no "\", no scheme.
export function safeNextPath(raw: string | null | undefined): string | null;
```

Conventions:

- The server reads `process.env.API_URL` (default `http://localhost:4000`, same as `next.config.ts`) and calls `GET {API_URL}/api/v1/users/{username}` with no cookies, so it always gets the visitor view. It parses the body with `profileHeaderSchema`.
- Timeout 4 seconds (`AbortSignal.timeout`). `cache: 'no-store'`.
- `ServerProfile.unavailable` never breaks the page: the client renders the skeleton and the existing waking logic, and the metadata is the generic Verso one.

## Behavior

**Frame (`ProfileFrame`, client).** Reads `useSession()`.

- Session pending or no session: renders the visitor frame: a slim bar with the Verso wordmark (links to `/`), "Sign in" (links to `/sign-in?next=/u/{username}`) and "Sign up" (`/sign-up`). The server HTML uses this frame.
- Session present: renders `RequireOnboarded` + `AppShell` exactly like `(app)/layout.tsx`. A signed-in reader with an unfinished onboarding is sent to onboarding, as everywhere.
- Session error: the visitor frame stays, so a cold API never hides a public page (changed during implementation; the first draft showed an `ErrorState`).

**Page (`u/[username]/page.tsx`, server).**

1. `getServerProfile(username)`.
2. `not-found`: call `notFound()`; `u/[username]/not-found.tsx` shows the `profile.notFoundHeading` and `notFoundBody` view with a link home. HTTP status 404.
3. `ok`: render `ProfilePage` with `initialHeader={header}`. `useProfile` gets `initialData` and `initialDataUpdatedAt: 0`, so the first paint (and the SSR HTML) uses the visitor header and the client refetches at once with the real session. For a signed-in viewer this swaps relationship and `canViewContent` after the refetch.
4. `unavailable`: render `ProfilePage` with no initial data.

While the client has no confirmed session, `FollowButton` does not render (it would show "Follow" for the owner for one frame). Counts and favorites render from the server header.

**Visitor on the client.**

- Follow or Request to follow, when the session is missing: the button is a link to `/sign-in?next=/u/{username}`. It keeps its label.
- Tabs and status sub-tabs work as for a signed-in reader, through the open API. A private profile shows the lock, "This account is private" and the same sign-in link as button label "Request to follow". No tabs, no favorites.
- Own-only controls ("Change favorites") never show without a session.

**Metadata (`generateMetadata`).**

| State | `<title>` | description | `robots` | OG image |
| --- | --- | --- | --- | --- |
| public | `{name} (@{username}) · Verso` | the bio cut at 160 characters, else `{name} shares what they read on Verso.` | index | the card with favorites |
| private | `{name} (@{username}) · Verso` | `This account is private.` | `noindex, nofollow` | card without favorites and counts |
| not found | `Profile not found · Verso` | none | `noindex` | none (wordmark card) |
| unavailable | `Verso` | none | `noindex` | wordmark card |

`og:type` is `profile`, `og:url` and the canonical link are `{origin}/u/{username}`. `twitter:card` is `summary_large_image`. The origin comes from `NEXT_PUBLIC_WEB_URL` when set, else the request host header. The title and descriptions are translated for the request locale.

**OG card (`opengraph-image.tsx`).** `size = { width: 1200, height: 630 }`, `contentType = 'image/png'`, `alt` = the title. Layout: parchment background, brass rule, wordmark top left, name large, @username, "{n} books read this year" (public only), up to four favorite covers on the right at 2:3. A favorite without a cover (or one whose image does not load in 3 seconds) is drawn as a plain tile with its title, never an error. Covers are fetched on the server and inlined as data URIs, so a dead cover URL cannot make the image fail. Colors come from `og-colors.ts`, a single file that mirrors the light tokens (see Decisions). No emoji.

**Sign-in `next`.** `/sign-in?next=/u/{username}`: after email sign-in, after Google sign-in and when already signed in, go to `safeNextPath(next) ?? '/home'`. A bad value falls back to `/home`. For Google, `next` becomes the `callbackURL`. The sign-up link does not carry `next`; a new account goes to onboarding as today.

## Implementation plan

1. `safe-next.ts` + unit tests. Wire `next` into `SignInForm`, `GoogleButton`, `useRedirectIfSignedIn`. Run the web unit tests.
2. `server-profile.ts` (`getServerProfile`) + unit tests with a stubbed `fetch` (ok, 404, 500, timeout, invalid body).
3. Move the route to `app/u/[username]/` with `layout.tsx` (renders `ProfileFrame`), `page.tsx` (server) and `not-found.tsx`. Add `ProfileFrame` and `VisitorBar`. i18n keys. The page still works for signed-in readers; run `profile-page.spec.ts` and `followers.spec.ts` to confirm nothing broke.
4. `useProfile` accepts `initialHeader`; `ProfilePage` passes it; `FollowButton` waits for the session and turns into the sign-in link for visitors; the private notice shows the same link. Unit tests for `use-profile` and `FollowButton`.
5. `generateMetadata` and the metadata table, with unit tests of the pure part (`profileMetadata(serverProfile, locale)`).
6. `opengraph-image.tsx` and `og-colors.ts`, with cover inlining and fallbacks. Manual check: open `/u/{username}/opengraph-image` in the browser.
7. e2e: `profile-public.spec.ts`, one case in a mobile spec, visitor view in `a11y.spec.ts`; any cover fixture in `support/fake-open-library.mjs`; update tests that broke by the move.
8. Docs and ROADMAP tick.

## Acceptance criteria

- [x] `GET /u/{username}` with no cookies of a public profile answers 200 and its HTML contains the display name, the @username, the bio and the title of a favorite.
- [x] The same HTML has `og:title`, `og:description`, `og:image`, `og:url`, `og:type=profile`, `twitter:card=summary_large_image` and a canonical link; `og:image` points to `/u/{username}/opengraph-image`.
- [x] `GET /u/{username}/opengraph-image` answers 200 with `content-type: image/png`, for a public profile, a private profile and an unknown username.
- [x] A private profile's HTML has `robots` `noindex, nofollow`, no favorite title and no bio, and shows "This account is private".
- [x] An unknown username answers HTTP 404 and shows "We could not find this profile".
- [x] When the API is down or slower than 4 seconds, `/u/{username}` still answers 200 with the generic title `Verso` and `noindex`, and the page shows the skeleton, then the profile when the API answers. Checked by unit tests (`server-profile`, `profile-metadata`), not in the browser: Playwright cannot intercept the server fetch.
- [x] A visitor sees the slim bar with "Sign in" and "Sign up", and no search, no bottom tab bar and no avatar menu.
- [x] A visitor on a public profile can open the Library, Reviews and Highlights tabs and load more.
- [x] A visitor who clicks Follow lands on `/sign-in?next=/u/{username}`; after signing in with email they are back on the profile and the button reads "Follow".
- [x] `safeNextPath` returns null for `https://evil.test`, `//evil.test`, `/\evil`, `javascript:alert(1)`, an empty value and a value with no leading slash; it returns `/u/maria` for `/u/maria`.
- [x] A signed-in reader opening `/u/{username}` sees the shell (top bar, tab bar on mobile); the own profile shows no Follow button at any moment of the load.
- [x] A signed-in reader with an unfinished onboarding opening a profile is sent to onboarding.
- [x] Spanish: with `Accept-Language: es`, the visitor bar, the title description and the OG text are in Spanish.
- [x] A new unit test file covers `safeNextPath`, `getServerProfile` and `profileMetadata`.
- [x] e2e `profile-public.spec.ts` passes; existing profile e2e specs pass (updated only where the move required it).
- [ ] `pnpm lint && pnpm typecheck && pnpm test` pass. `pnpm test:e2e` passes once in Close.

### UI states: Public profile (visitor frame and page)

- [x] **Normal:** renders the SSR header and favorites, the visitor bar and the tabs.
- [x] **Loading:** N/A for the SSR path (content is in the HTML). When the server fetch is unavailable, the existing `ProfileSkeleton` shows with no layout jump when data arrives.
- [x] **Empty:** a public profile with no favorites shows no favorites row; empty tabs keep the SPEC 42 messages.
- [x] **Error:** the existing `ErrorState` with Retry when the client fetch fails; the 404 view for an unknown username.
- [x] **Light theme:** legible, tokens only.
- [x] **Dark theme:** legible, tokens only. The OG card is always light (it is an image).
- [x] **Mobile:** visitor bar fits at 360px (wordmark and two links), no horizontal scroll.
- [x] **Desktop:** works at 1280px.

### UI states: Visitor bar and not-found view

- [x] **Normal:** wordmark and two links, keyboard reachable, focus ring visible.
- [x] **Loading:** N/A, static.
- [x] **Empty:** N/A, no data.
- [x] **Error:** N/A, no data.
- [x] **Light theme / Dark theme:** both legible, tokens only.
- [x] **Mobile / Desktop:** both work.

## Decisions

- **Yes:** move `/u/[username]` out of `(app)` into a layout with an adaptive frame. One URL for shared links and in-app links. **No:** a second `/public/u/...` route, because shared links would not match the in-app URL.
- **Yes:** SSR the header and favorites only; tabs stay client-rendered. It covers the link preview and what a crawler needs. **No:** SSR of every panel, which needs server versions of every tab for little gain.
- **Yes:** the server always asks as a visitor, then the client refetches with the session (`initialDataUpdatedAt: 0`). It avoids forwarding cookies from the web server to the API and keeps SSR output identical for everyone. Cost: a signed-in reader may see the visitor view for one frame, which the Follow button rule hides.
- **Yes:** private profile gets a lock view, `noindex` and a card with name and @username only. The name and handle are already visible to any signed-in reader.
- **Yes:** Follow for a visitor is a link to sign-in with `next`. **No:** a hidden button; it loses the hook of a shared link.
- **Yes:** the session decides the frame on the client (visitor frame while pending). **No:** reading the session cookie on the server to pick the frame; it makes the layout dynamic for every route and adds a second auth path.
- **Yes:** the OG image uses the `next/og` default font. Next's `ImageResponse` cannot read `next/font` and needs a font file; bundling Cormorant would add a binary asset to the repo. **No** for now; it can come in its own task if the plain card looks weak.
- **Yes, with an exception to flag:** `og-colors.ts` holds a few hex values mirrored from the light tokens, because an image renderer cannot read CSS variables. This is the one place raw hex is allowed. The file says so in a comment, and a unit test checks each value equals the matching token in `styles/tokens.css`, so the two cannot drift.
- **Yes:** covers are fetched on the server and inlined with a 3-second limit and a plain-tile fallback. A dead cover URL must not turn a shared link into a broken preview.
- **Yes:** 4-second timeout on the server fetch, because Render Free sleeps and a hanging SSR would make a shared link look dead. **No:** retries on the server.
- **Yes:** `next` accepts only in-app paths (open-redirect rule). **No:** carrying `next` through sign-up; a new account goes to onboarding and then Home.
- **No:** `sitemap.xml`, JSON-LD and ISR. Five users and no growth target; each can be its own task.

## Risks

| Risk | Mitigation |
| --- | --- |
| API asleep on Render Free makes SSR slow or empty | 4-second timeout, `unavailable` renders the client skeleton and generic metadata. |
| Dead or slow cover host breaks the OG image | Covers are fetched with a 3-second limit and fall back to a plain tile; image generation never throws on a cover. |
| Open redirect through `next` | `safeNextPath` allows only in-app paths; unit tests list the attack strings. |
| Hydration mismatch (server visitor view vs. signed-in client) | The session-dependent parts (Follow button, shell) render only after the session is known; the SSR HTML uses the visitor frame, and the client swaps the frame after mount. |
| Moving the route breaks links and e2e paths | The URL is unchanged. Step 3 runs the profile e2e specs before going on. |
| Private data leaks into metadata | Metadata is built from the visitor view only; a unit test asserts a private header yields no bio and no favorites. |
| Raw hex in the OG card drifts from tokens | `og-colors.ts` has a unit test against `styles/tokens.css`. |

## What is **not** in this spec

- Anonymous pages other than `/u/{username}`.
- SSR of the Library, Reviews and Highlights tabs.
- The marketing landing page, `sitemap.xml`, `robots.txt` and structured data.
- Followers and following modals for visitors.
- A custom font in the OG card, ISR or caching of profile pages.
- `next` carried through sign-up.

Each one of those, if it lands, goes in its own spec.
