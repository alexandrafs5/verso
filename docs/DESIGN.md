# Verso — Design Specification

Nov 19, 2026 · @Ale

## Overview

Verso is a personal-first reading platform — "Goodreads done right": a beautiful, quiet place to track what you read, keep what you highlight, and understand how you read. Social features exist but are secondary to the personal library.

**What Verso fixes about Goodreads**

- Ugly, dated, unintuitive interface → Verso is elegant, minimal and calm.
- Search returns hundreds of near-duplicate editions → Verso shows **one result per book (work)**; editions live inside the work and are optional to pick.
- Catalog full of junk entries → Verso only stores editions a real user added, and user-created books stay private until an admin approves them.

**Primary user:** an avid reader who treats reading as a ritual. Small audience (the owner plus friends); portfolio-grade quality.

**Platforms:** one responsive web app (desktop, tablet, mobile), installable on phones as a PWA. No native app.

**Languages:** English and Spanish at launch, chosen from the device/browser language and changeable in Settings. All code and documentation are in English.

### How to use this document

Every screen and feature carries a phase tag. Design everything for visual coherence, but implementation happens phase by phase (e.g. "implement only \[F1\]").

| Tag | Phase | Scope |
| --- | --- | --- |
| \[F1\] | Core web | Auth, catalog, library, progress, annotations, reviews, stats, profiles, follow, Goodreads import, admin, landing |
| \[F1.5\] | Mobile app | PWA: installable, bottom tab bar, barcode scanning, Web Push notifications |
| \[F2\] | Wrapped | Yearly reading recap |
| \[F3\] | Feed | Activity from people you follow, on the Home screen, with likes and comments; direct messages between users |
| \[F4\] | Clubs | Reading clubs with voting and per-chapter forum threads |
| \[F5\] | Recommendations | AI book recommendations |
| \[Future\] | Not planned yet | Listed in the last section; do not design in detail |

Every screen must define its **default, loading (skeleton), empty and error states**, in light and dark mode, at mobile, tablet and desktop widths.

## Glossary

These terms are used consistently in the UI and in this spec.

| Term | Meaning | UI rules |
| --- | --- | --- |
| Work | A book as an idea ("Pedro Páramo"), independent of printing | Search results and the book page are always at work level |
| Edition | A specific printing: ISBN, language, publisher, year, page count, format, cover | Picked automatically (original language, else the user's language, else the first listed); changeable via the edition selector |
| Author | Person who wrote a work | Has its own page |
| Series | Ordered set of works ("Book 2 of X") | Has its own page; data may be missing for some books |
| Status | One of 4 fixed, mutually exclusive states: Reading, Read, Want to read, Abandoned | A book has exactly one status; cannot be deleted or renamed |
| Tag | User-created shelf with a name and a color ("Favorites 2026") | A book can have many tags |
| Reading | One read-through of a book, with start/finish dates (optional) and progress | Rereading creates a new reading; "Read ×3" = 3 finished readings |
| Session | A manual progress log: date + new page/percentage | Any progress on a day counts toward the streak |
| Streak | Consecutive days with at least one session, in the user's time zone | Breaks with no grace days |
| Highlight | Literal text from the book, tied to a page | Can have many notes |
| Bookmark | A marked page with no book text | Can have many notes |
| Note | The user's own reflection, short or very long | Always attached to a highlight or bookmark |
| Review | Final opinion of the book, optional, one per book, editable | Public or private; public ones must declare spoilers before publishing |
| Rating | Optional, one per book, editable; stored 0–100 | Displayed in the user's chosen scale |
| What can be added | Follows the reading history, not the current status | Never started: nothing. First read: highlights, bookmarks, notes. Finished or abandoned (rereads included): also rating and review. What already exists can always be edited and deleted |
| Manual book | A book the user created by hand | Private to its creator until the admin approves or merges it |
| Visibility | Public / Private / Inherit, resolved user → book → item | See Privacy controls in Global patterns |

## Brand and visual identity

Verso should feel like a private library at night: leather, dark wood, tall bookshelves, warm lamp light, a glass of wine — quiet luxury, "old money", never flashy. Reading is treated as a sacred ritual. Elegant and minimal, with warm pops of color.

**References:** Fable (warmth, book-centric), "Sudoku – The Clean One" (clean, no noise), classic luxury cars and cigar lounges (deep, warm, strong colors).

### Color palette — "Burgundy and tobacco"

| Token | Light mode | Dark mode | Use |
| --- | --- | --- | --- |
| background | #F3ECDF (cream paper) | #1E1A17 (warm charcoal) | Page canvas; never pure white or pure black |
| surface | #FAF6EE | #27221E | Cards, panels, top bar |
| surface-raised | #FFFDF8 | #312A25 | Modals, menus, popovers |
| text-primary | #1E1A17 | #EFE6D6 | Body and headings |
| text-secondary | #5E554C | #B3A797 | Metadata, helper text |
| border | #E2D8C6 | #3A322B | Hairlines (1px) |
| accent (wine) | #5C1A24 | #A04452 | Primary buttons, Reading status, active nav, links |
| tobacco | #7A4E2D | #C08F68 | Secondary accent, charts, generated covers |
| brass | #B08D57 | #C4A26B | Thin rules, focus details, streak and achievements, highlight quote bar |
| success | #4F6B3A | #7E9C66 | Confirmations |
| warning | #8A5A14 | #D3A04E | Warnings |
| danger | wine | wine text (#D88A95) | Errors and destructive actions. Same wine as the accent, never a separate red; destructive buttons look like primary buttons |

Contrast-adjusted for WCAG AA (text >= 4.5:1 on background, surface and surface-raised): warning light, tobacco dark. Brass light (2.6:1) is decorative only; focus rings use `--focus-ring` (#8F6F3A light, brass dark).

Rules: wine is an accent, never a large background except in the landing's final call to action and Wrapped. Brass is the "pop" — used sparingly, mostly as 1px lines and small details. Dark mode follows the system by default; users can force light or dark. All text/background pairs must meet WCAG AA (verify the values above and adjust if needed).

Landing tokens (`--landing-*`, SPEC 58): the hero and the footer keep their dark colors in both themes. They cover the night background (#1E1A17), ink, muted text, the wine button, brass, the bookshelf case and wood, the cream spine and the lamp glow. Values are in `apps/web/src/styles/tokens.css`.

Tag colors (user-selectable): wine, tobacco, brass, forest green #2F4A36, navy #1C2638, oxblood #5A1C1E, slate #4A5560, sand #C9B48F.

### Typography

- **Display serif:** Cormorant Garamond (500, with italic) — logo, page titles, book titles on detail pages, highlight quotes, generated covers, landing headlines. Only at 20px and up.
- **UI sans:** Inter (400, 500, 600) — everything else: navigation, buttons, forms, metadata, tables.
- Scale (desktop): display 56/64 · h1 40/48 · h2 28/36 · h3 20/28 · body 16/26 · small 14/22 · caption 12/18. Reduce display and h1 \~25% on mobile.
- Numbers in stats use Inter with tabular figures.

### Shape, elevation, icons

- Corner radius: 6px for cards, inputs and buttons; 4px for chips and tags; book covers 2px on the spine side, 4px on the open side. Nothing pill-shaped except toggles and avatars (circular).
- Shadows: soft, warm-tinted, low (e.g. 0 1px 2px and 0 8px 24px of rgba(30,26,23,0.08)). Used for covers, modals and menus only. Cards rely on borders.
- Icons: thin line icons (1.25–1.5px stroke, e.g. Lucide or Phosphor Light), always paired with a text label except universally obvious ones (close, search, more "⋯", bell, and the Library grid / list toggle, which is two icons as in the prototype, each with an accessible name). **No emojis anywhere in the UI.**
- No illustrations. Empty states use text only.

### Motion

Subtle and slow-ish: 150–250ms ease-out transitions, fades and small translations. Finishing a book triggers a brief brass shimmer on the cover and the "Read" badge — no confetti. Streak increments animate the number gently. Respect reduced-motion settings.

### Voice and copy

Neutral and functional, sentence case, no exclamation marks, no emojis. Examples: "Book added to Want to read", "Session saved", "Start by adding the book you're reading". Every string exists in English and Spanish; Spanish runs \~20% longer, so layouts must tolerate it.

### Logo

Wordmark only: "Verso" in Cormorant Garamond, italic or roman (designer to explore both), in text-primary or cream on dark. No symbol. Favicon/app icon: a refined "V" monogram from the same wordmark on wine.

### Generated covers

When a book has no cover: a cloth-bound book look — solid background from {wine, tobacco, forest green, navy, oxblood, slate}, chosen deterministically from the title; an inset 1px brass frame; title in Cormorant Garamond italic, centered, cream; author in small Inter caps at the bottom. Same aspect ratio as real covers (2:3).

## Global patterns

### Web navigation \[F1\]

A horizontal top bar, editorial in feel, on every signed-in screen:

- **Left:** "Verso" wordmark → Home.
- **Center:** Home · Library · Stats (active item underlined with a 1px brass rule).
- **Right:** search field (compact, 260px, with a ⌘K / Ctrl K hint; also opens with ⌘K / Ctrl+K) · notification bell with unread count · avatar menu (Profile, Settings, Admin — only for the admin role, Sign out).
- **Back:** screens that are not a tab root (everything but Home, Library and Stats) show a text link with an arrow above the content on desktop, named after the place it returns to ("Library", "Search"), and a back arrow in the top bar below 768px. It goes back in the browser history, or to Home when the page was opened directly. The shell (top bar, tab bar, avatar menu) is on every signed-in screen.
- **Below 768px:** the top bar shows wordmark, search and bell; navigation moves to the bottom tab bar (see Mobile as a PWA).

### Search behavior \[F1\]

Typing in the top-bar field opens a dropdown with quick results: **Books** (max 5 works) in F1, and a **Users** group (max 5) under it, from user search (M8.5, SPEC 44). It shows once the query has 2 characters; a failed or empty users request draws no group and leaves the books alone. A user row shows avatar, name, @username and a lock badge for a private profile, and opens the profile. Enter opens the full search results page. Recent searches show when the field is focused and empty. A genre alone is a valid search: `/search?genre=<subject>` (the target of the S3 genre chips) lists books of that subject, most editions first, with an empty field and a removable chip (SPEC 18).

### Responsive

Breakpoints: mobile < 768px, tablet 768–1199px, desktop ≥ 1200px. Max content width 1200px, centered. Cover grids reflow: 2 columns mobile, 4 tablet, 6 desktop.

### States (every screen)

- **Loading:** skeletons shaped like the final content (cover rectangles, text lines), never spinners for whole pages.
- **Empty:** a short heading + one sentence + one primary action, text only, centered in the content area.
- **Error:** what happened + what to do + a Retry button, centered like the empty state. Inline field errors under inputs.
- **Toasts:** inverted bar (ink background, page-colored text, bold underlined Undo), bottom-center, auto-dismiss in 4s, for confirmations ("Session saved") and undo where possible ("Book archived · Undo").

### Accessibility

WCAG 2.1 AA: contrast, full keyboard navigation, visible focus ring (2px brass outline with offset), labels for all inputs, alt text for covers ("Cover of {title}"), touch targets ≥ 44px, reduced-motion support.

**Built in SPEC 60 (M12.3):**

- The 44px rule follows the pointer: every touch screen at any width gets it, and a mouse keeps the compact sizes. Exception: the cells of the stats calendar stay 14px.
- "Skip to content" is the first Tab stop on every screen with a header or navigation bar, visible only on focus. `/search` still puts the focus in its field.
- Every screen has a browser title, "{page} · Verso". Book, work, author and series pages use the name once it loads. Landing and public profile keep their own titles.
- An unknown address shows the not-found page: heading "Page not found", one line and a link to Home (signed in) or to the start page (visitor). It has no header. A signed-in screen that answers "not found" itself (an admin screen for a normal reader) keeps the shell.

### Internationalization

All UI text in English and Spanish. Titles are never translated. A synopsis shows in the reader's language when a source has it in that language. Dates, numbers and plurals follow the active locale ("1 book / 2 books", "1 libro / 2 libros").

### Rating display

Stored 0–100; displayed per user preference:

- Stars (choose whole, half or quarter steps) — drawn as thin outline stars filled in brass.
- 1–10 with one decimal ("7.3").
- 1–100 ("73").

The star picker has a − and a + button (one step each), the value in words next to it ("4.25 stars of 5") and one line under it: "Tap the stars or use − and + to adjust. With a keyboard, use the arrow keys." Stars are 36px.

Ratings are always optional. The rating input matches the chosen scale (star picker, slider with numeric field). Other users' ratings are shown in the viewer's own scale.

### Progress display

Users choose to view and enter progress in pages or percentage (Settings, and a toggle inside the Log progress modal). If an edition has no page count, progress is percentage only. Progress bars are thin (3px), brass fill on a border-colored track.

### Privacy controls

Visibility resolves in three levels; each item can be Public, Private or Inherit:

1. **User:** profile Public or Private; default visibility for annotations.
2. **Book in library:** hidden from profile or visible; default visibility for that book's annotations.
3. **Item:** each highlight, bookmark and note can override what it inherits.

A review does not inherit: it is Public or Private, and starts Private (SPEC 34).

UI: a small lock icon on every annotation and review (closed = private, open = public) toggles its visibility, with a tooltip explaining where the value comes from ("Private — inherited from this book" for an annotation, "Private — set on this review" for a review). A private profile hides everything from non-followers, including public reviews — they do not appear on book pages either.

## Public screens

### P1. Landing \[F1\]

The brand's showcase; the first thing a recruiter sees. Top bar: wordmark left; "Sign in" (ghost) and "Create account" (primary) right.

1. **Hero — "the library at night".** Always dark (warm charcoal) regardless of theme. Left: headline "Your library. Your ritual." / "Tu biblioteca. Tu ritual." in display serif; subheadline "Track what you read, keep what you highlight, and discover how you read. No noise."; primary button "Create account", text link "Sign in". Right: a tall bookshelf composed of generated cloth-bound covers in wine, tobacco, forest green and cream, on shelves edged with a thin brass line, softly lit by warm lamp light. No stock photos.
2. **Transition to day:** scrolling shifts to the cream background.
3. **Key features** (4 blocks, line icon + title + one sentence): Library with one result per book; Progress and streaks; Highlights, bookmarks and notes; Stats.
4. **App preview:** a framed screenshot of the Library and the Book detail, desktop and phone side by side.
5. **Why Verso:** three short statements — no edition chaos; real privacy (public, private, per item); built for readers who take reading seriously.
6. **Final call to action:** "Start your library" + Create account.
7. **Footer:** wordmark, link to the GitHub repository, copyright year. No language switch here (language follows the browser; change it in Settings).

The call to action adds "Free. Bring your Goodreads history with you." The sections between the hero and the footer follow the theme, except the final call to action, which is wine in both. The landing switches to two columns at 900px. A signed-in visitor is redirected to `/home`.

Alternative headlines for exploration: "Read with intention.", "For those who read slowly.", "Reading deserves better.", "Every page counts."

### P2. Sign in / Create account \[F1\]

- **Layout:** split screen. Left half (dark, wine or charcoal): a literary quote from a public-domain author in large serif italic, with the author's name; it changes on each visit. Right half: the form on surface color. On mobile the quote collapses to a short band at the top.
- **Create account:** name, email, password (with show/hide and strength hint), "Create account" button, divider "or", "Continue with Google". Link to Sign in.
- **Sign in:** title "Welcome back", subtitle "Sign in to your library."; email, password, "Forgot password?" link, Sign in button, Google button, link to Create account. Create account has the subtitle "Start your library. It takes a minute." Fields are 44px high on the raised color, buttons 46px.
- **Verify email:** confirmation screen "Check your inbox" ("We sent a confirmation link to {email}. Open it to verify your account.") with the email shown and "Resend email" (with cooldown timer).
- **Forgot password:** title "Reset your password", email field and "Send link" → "If an account exists, we sent a link". **Reset password:** title "Choose a new password", new password + confirm, "Save password".
- Errors: wrong credentials, email already in use, expired link, rate limited.

### P3. Onboarding \[F1\]

One step per screen, with a full-width thin progress bar under the header (italic wordmark left, "Step 2 of 8" right). Choices are cards with the radio dot on the right, the goal is a large underlined number, and the photo is a 128px circle with its buttons beside it. Back button on every step after the first (step 1 has nowhere to go back to); optional steps show "Skip".

1. **Name and username** (required): display name; @username with live availability check.
2. **Profile photo** (optional): upload and crop to circle; initials fallback.
3. **Bio** (optional): a multi-line field, up to 300 characters, with a live counter. Left empty, Continue moves on without saving.
4. **Rating style:** three selectable cards — Stars (then whole/half/quarter), 1–10 with decimal, 1–100 — each with a live interactive preview.
5. **Progress style:** Pages or Percentage, with a small progress-bar preview.
6. **Profile privacy:** Public or Private, each with a one-line explanation of who sees what.
7. **Yearly goal** (optional): number input "How many books do you want to read in {year}?", where the year is the current year in the user's time zone. Left empty, Continue moves on without saving.
8. **Coming from Goodreads?** (optional): explanation + "Import my library" (goes to the import flow) or "Skip". Built in SPEC 56: "Import my library" finishes onboarding and opens `/import`.

End: lands on Home in its empty state.

## Core app screens \[F1\]

### S1. Home

- **Greeting, always present and changing:** by time of day ("Good morning / afternoon / evening, Ale") in display serif. Optional second line, contextual and sober: "40 pages left in *Pedro Páramo*", "12 days in a row", "No reading logged today".
- Sections, in order:
  1. **Currently reading:** horizontal carousel of large covers. Each card: cover, title, author, thin progress bar, "p. 150 of 300" or "50%", and a "Log progress" button (opens S9). Rereads show "Reread · Read 2×".
  2. **Streak:** current streak number ("12 days") + the last 7 days as small marks (filled brass = read, outline = not).
  3. **Yearly goal:** headed "{year} goal", "12 of 30 books" with a progress bar; link to set a goal if none.
  4. **This month:** headed with the month name ("December"): pages read, books finished, average pages per day.
  5. **Recent highlights:** the 3 latest highlights (serif italic with the brass bar, cut after 4 lines), each with a "{title} · p. {page}" link (a percentage for a book without pages) to the book. No highlights yet: "No highlights yet".
  6. **Want to read:** a row of covers to pick the next book.
  7. &#91;F3\] Feed section (see F3). \[F5\] "For you" recommendations (see F5).
- **Empty state (new user):** "Start by adding the book you're reading", an inline search field, and a secondary button "Import from Goodreads".
- **As built (SPEC 29):** one request, `GET /v1/home`. The second line follows the design reference: after a session today it is the streak ("12 days in a row"); otherwise it counts the pages left in the book closest to its end and adds "no reading logged today" ("24 pages left in Mrs Dalloway · no reading logged today"), or says only "No reading logged today" when no book has pages to count. A user with an empty library gets no line. The goal counts finished readings dated in the year (rereads count, archived books count) and, with no goal, links to Settings → Yearly goal (M5.6). "This month" divides pages by the days of the month with a session, as Stats does. Want to read shows the 12 newest covers and "See all" opens the Library on that tab. The empty state shows only when the library has no books; its "Import from Goodreads" button opens `/import` (SPEC 56). Feed, "For you" and the install banner belong to later phases. Recent highlights (SPEC 35) leaves out archived books; hidden-from-profile books still show, because only the owner sees Home.

### S2. Search results

- Query field at top, tabs **Books** and **Users**. Books has no count (the API returns no total, SPEC 44); Users shows its total, "Users (3)". The tab lives in the URL (`?tab=users`) and a genre search shows no tabs.
- **Books:** Near-duplicate works are merged into one row, and 1-edition entries stay folded until the single "Load more" button after the list is pressed, which also loads the next page when there is one (M3.3b); the design has no second button. Colouring books, summaries, study guides, workbooks and analyses are not listed (also not in the quick results, author pages or series), unless the query asks for them or the book is in the user's library. Collections, box sets and omnibus volumes are folded with the 1-edition entries; when a search has nothing else, they are the rows (SPEC 62). List rows — cover thumbnail, title (serif), author(s), first publication year, number of editions ("12 editions"). A long author list shows three names and "and N more", here and wherever authors are listed. If the book is in the user's library, its row shows the status in the Add-to-library control, and the row links to the saved work. Click → Work page.
- Quick action on each row: the Add-to-library control (below), also on the folded rows once shown. At the right end of the row from tablet width, under the book text on phones (from the row edge on narrow phones: below 380px here, below 420px on S6, so it fits). The top-bar quick results have no control and no badge.
- **Users** (M8.5, SPEC 44): avatar, display name, @username, "Private" lock badge if applicable. Click → Profile (follow button lives only there). Matching is by prefix on username and name (and any later word of the name), at least 2 characters, never the caller. "Load more" pages the list. Empty: "No users match ‘{query}’". A 1-character query says "Type at least 2 characters to search users" and sends nothing. Error: message and Retry.
- "Can't find your book? Add it manually" link at the bottom of book results → S14. The same link shows on the search page before any search, under the recent searches or the prompt.
- Empty: "No books match ‘{query}’" + manual add link. Error and loading states as global.

### Add-to-library control (reusable)

A split button: the large part adds the book to **Want to read**; a small chevron tab opens a menu with all statuses (Reading, Read, Want to read, Abandoned). Once added, it becomes a status dropdown showing the current status, followed by "×N" when the book was read twice or more ("Read ×2"). Picking another status changes it at once, with no confirm dialog; the dropdown is disabled while the change is pending. Adding shows the toast "Book added to {status}" and changing shows "Status changed to {status}"; a failure shows a toast and the control works again.

### S3. Work page

- **Layout:** classic editorial — large cover left (with soft shadow), info right. The "Back" link (see Web navigation) sits above the content on S2, S3, S5, S6 and S8.
- **Info:** title (display serif), subtitle, author(s) linked to S5, series line "Book 2 of {Series}" linked to S6 (when known), genres as clickable chips (→ search filtered by genre; a fixed list of 23 genres in `packages/shared` maps the subjects of a work to translated chips (at most 5), and a work that matches none shows its first raw subjects, SPEC 18), first published year, page count of the selected edition, synopsis (collapsed to 5 lines with "Read more"). A synopsis from Wikipedia, in the reader's language, comes first and has a "From Wikipedia" link under it; without one, the edition blurb in that language, else the Open Library text. The first published year is the Wikidata one when known, and Wikidata gives genres to a work without chips (SPEC 63). A Wikidata series, with its number, comes before the subject one (SPEC 64). S8 shows the same year, synopsis and link.
- **User block:** Add-to-library control, above the edition line; it adds the edition shown. If in library: link "Go to my book" (S8, SPEC 28). Showing the progress and the rating here too is not built yet. Edition line: "Edition: Spanish · Penguin · 2019 · 320 pages · Change" (opens S4). Choosing an edition changes the page; for a book in the library it also saves that edition, with the toast "Edition saved" (its progress is converted, see S4). A book in the library opens on its saved edition. Otherwise the default edition is the first one in the original language of the book, then the first one in the interface language, then the first one (SPEC 18). The cover is the one search shows until the user chooses an edition. A book in the library shows the cover of its saved edition, the same as in the library, so adding a book can change the cover. A chosen or saved edition without a cover shows the generated cover. A book in the library also has a quiet "Remove from library" button under the control, which opens the dialog of S8; afterwards the control is the add button again and the edition on screen stays. Adding an archived book (here or in any add control) opens "You archived this book" with Restore and Cancel; Restore brings it back as it was and ignores the status just picked (SPEC 24).
- **Reviews:** public reviews from public profiles only, newest first. Each: avatar, name, rating in the viewer's scale, date, text (collapsed if long). Reviews marked with spoilers show "This review contains spoilers · Show". Empty: "No reviews yet". Built in SPEC 45 (M8.6): a "Reviews" section under the info block, 10 per page with "Load more"; the reviewer's name links to their profile; your own public review shows like the others, your private one never; archived and hidden books and private profiles are left out, and a follower of a private profile gets no exception.
- No community averages or reader counts in F1.

### S4. Edition selector (modal)

- Language filter (chips) at top; list of editions: cover, language, publisher, year, page count, format (paperback, hardcover, ebook), ISBN. The current one is marked "Selected".
- Selecting while a reading is in progress shows a note: "Your progress will be converted: p. 150 of 300 (50%) → p. 200 of 400". A row only highlights the pick: "Confirm" (inert while the pick is the current edition) updates the work page and, for a book in the library, saves the edition; "Cancel" closes. The percentage is kept and the page is recomputed.
- The language chips appear only when the editions have two or more languages.
- With many editions only the chips and the list scroll; the title, the conversion note and Cancel / Confirm stay in view (SPEC 30).

### S5. Author page

- Photo (or initials on tobacco), name in display serif, life years, biography (collapsed, "Read more"). Wikimedia data when known (SPEC 65): the photo from Wikimedia Commons with a "Wikimedia Commons" link under it, the biography from Wikipedia in the reader's language with "From Wikipedia" under it, and Wikidata years, also for the works. A photo that fails to load shows the initials and no link. On phones the photo sits above the text, centered; from tablet width, beside it.
- Works as a cover grid ordered by release year (the API orders them; Open Library dates some first editions wrongly), about 60 main works for a prolific author; covers of books in the user's library show a small status badge on a corner ("Reading", "Read ×2" from two finished reads).
- Collections and omnibus volumes stay behind a "Show more (N)" button under the grid; once open it reads "Show fewer". No button without them. An author with only collections shows them in the grid (SPEC 62).

### S6. Series page

- Series name, "You've read 2 of 5": the listed books with at least one finished read, out of the listed books. Shown also when it is 0, hidden for an empty list.
- Ordered list: number (1, 2, 3…), cover, title, year, the Add-to-library control (it shows the user's status for a saved book), placed as in S2. For Open Library works the series comes from the `series:<name>` subjects (id `ol:<name>`) and the list comes from a subject search, ordered by publication year, with no numbers because Open Library has no positions (SPEC 18). Series stored in our own tables are deferred to the end of F1 or F1.5 (SPEC 20). A series Wikidata knows (SPEC 64) lists its real books with their numbers (decimals such as 0.5 allowed), books without a number after them by year; the work page then says "Book 2 of {Series}". Its name is the English one, like titles. Without Wikidata data the list above applies.

### S7. My library

- No Back link: Library is a tab root.
- Header: "Library" + total count; view toggle (grid / list, icons only); sort menu: date added, title, author, rating, progress, date finished; "Add book" button (→ search) and an "Add manually" secondary button beside it (→ S14), so a book can be added by hand from the start.
- **Status tabs:** Reading · Read · Want to read · Abandoned · All (each with count). The screen opens on All, sorted by date added. Each sort has one direction: newest, A to Z or highest first, with books without the value last. Author sorts by the last word of the first author's name.
- **Tag chips** row under the tabs (colored dot + name), multi-select to filter; a book with any selected tag shows. The chips are hidden for a user without tags. A "Manage tags" link (→ Settings → Tags) sits at the end of the row for every user, also with an empty library, so the first tag can be created from a phone.
- **Grid card:** cover only. Thin progress bar on Reading books; small "×2" mark on rereads. On hover or keyboard focus: overlay with title, author, rating, and a "more" button with the quick menu. Without hover (touch) there is no overlay and the "more" button is always visible. The quick menu changes the status, then lists the tags as checkboxes (it stays open while they change; a filtered book leaves when it closes), then "Manage tags", then "Remove from library" (the dialog of S8). "Hide from profile" ("Show on profile" for a hidden book) sits after "Manage tags" (SPEC 33). The list view has no quick menu.
- **List row:** cover, title, author, status, progress, rating, tags, date (the finish date when sorted by date finished, else the date added). Phones show cover, title, author, status, progress and the lock. The alt text of a cover also names the authors ("Cover of {title}, by {authors}"), because it names the link.
- A card or row opens S8, the book detail (SPEC 28).
- Progress shows only for Reading books.
- Hidden-from-profile books show a small lock.
- The URL keeps the tab, tags and sort; the grid / list choice is remembered on the device.
- Pages load with "Load more".
- Empty per tab: e.g. "No books in Abandoned". With a tag filter: "No books match these tags" + "Clear tags". Whole-library empty: "Your library is empty" + "Add book" (the Home empty state is in S1, SPEC 29).
- No bulk actions in F1.

### S8. My book detail

The most important screen.

- **Header:** cover; title, author, synopsis with its "From Wikipedia" link and first published year as on S3 (SPEC 63), edition line (Change → S4); status dropdown; progress bar with numbers and "Log progress" button; rating input in the user's scale, shown once a read is finished or abandoned (or a rating exists); tags (add/remove, color chips); reading counter "Reread · Read 2×" when applicable; "⋯" menu: Reread (when Read), Abandon (when Reading), Start over (when Abandoned: resume from saved page is default), Hide from my profile, Annotation visibility (Public / Private / Inherit), Remove from library.
- **Tabs:**
  1. **Annotations:** ordered by page, no filters. "Add highlight" and "Add bookmark" buttons. A **highlight** shows the literal text in serif italic with a 2px brass bar on the left, page number, lock icon, and its notes nested below. A **bookmark** shows a page marker ("p. 80") with its notes nested below. Each item: "Add note", edit, delete. A book never started has no add buttons or "Add note"; the empty state says to start reading it. Notes support long text with line breaks; long notes collapse with "Read more".
  2. **Sessions:** list of sessions (date, from → to page or %, pages read), edit/delete each.
  3. **Readings:** history of read-throughs: "Reading 2 · started Mar 3, 2026 · in progress", "Reading 1 · Jan 2 – Feb 10, 2025 · finished", "Abandoned at p. 120". Dates editable; unknown dates shown as "Date unknown".
  4. **Review:** one review per book, editable. Until a read is finished or abandoned, the empty state says so and offers no button. Text editor, visibility toggle (Public / Private). When publishing as public, a required question: "Does this review contain spoilers?" Yes / No. A new review starts Private. The editor is inline in the tab; the saved view shows the text, the lock, "Contains spoilers", the last edit date, Edit and Delete (asks first). The lock makes a public review private at once, and opens the editor to publish a private one (SPEC 34).
- **Finishing:** when progress hits the last page or 100%, a dialog asks "Did you finish it?" → status becomes Read with today's date, brass shimmer, then optional rating (SPEC 28) and a review prompt: "Write a review" opens the Review tab editor, "Not now" closes (SPEC 34).
- **Remove from library** dialog: two option cards, each with a one-line explanation, then Cancel. Choose "Archive" (recoverable, hidden everywhere) or "Delete permanently" (removes the reading history, rating and tags of the book, and from M5 and M6 its sessions, annotations and review; a second confirmation step names the book and starts on "Back"). "Book archived" offers Undo. The dialog also opens from the S7 card menu and the S3 button (SPEC 24).

**Built in SPEC 28 (M5.4):** the route is `/library/{id}` (id of the library book). Tabs: Sessions and Readings only; Annotations and Review join in M6.2 and M6.4, and so do "Hide from my profile" and the annotation visibility items of the "⋯" menu (M6.3). The "⋯" menu holds Reread, Abandon, Resume, Start over and Remove from library, each only in its status. Tags are added from a menu and removed with the "x" of each chip. Sessions: date, "from → to" in the scale they were logged in, pages read (points in percentage), Edit and Delete (Delete asks first). Readings: "Reading N", dates ("started …" for an open or abandoned reading, "from – to" for a finished one), state; "Edit dates" opens a dialog with the start date and, for a finished reading only, the finish date; each date can be cleared and the page then says "Date unknown". A date cannot be after today and the finish cannot be before the start. After "Yes, I finished it" the dialog shows the shimmer and, for an unrated book, "How would you rate it?" with Save rating and Skip. A missing, foreign or archived book, or an id that is not valid, shows "We could not find this book" with a link to the library. Removing the book returns to the library.

**Built in SPEC 33 (M6.3):** the "⋯" menu adds "Hide from my profile" ("Show on my profile" for a hidden book) and the radio group "Annotation visibility": Public, Private, and Inherit with the account default in parentheses. A hidden book shows a small lock with "Hidden from your profile" under the title. A change shows no success toast; a failure keeps the old value and shows a toast.

**Built in SPEC 32 (M6.2):** the Annotations tab is the first and default tab. Highlights and bookmarks are ordered by position, 30 at a time with "Load more"; a highlight holds up to 5,000 characters and a note up to 20,000; a note longer than six lines collapses. Each highlight, bookmark and note has a lock that flips between Private and Public and goes back to inheriting when the new value equals the inherited one. Delete asks first. On a phone the add and edit forms are full screen (pulled into F1 from the F1.5 mobile list).

### S9. Log progress (modal)

- Opened from Home and Book detail. Book detail has it since SPEC 28 ("Log progress" in the header and in the empty Sessions tab). Home has it since SPEC 29 (on each Currently reading card). It also opens from the Library: "Log progress" in the card menu and a button on the list row, for books being read (SPEC 27). The Library entry stays.
- Fields: current page **or** percentage (toggle, defaults to the user's preference), date (defaults to today, editable for past days).
- **The toggle is remembered per book.** The first time a book is logged the toggle starts on the user's default (Settings, set in onboarding). When the user switches it, the choice is saved for that book and the modal opens on it from then on, until it is switched again. Changing the default in Settings never rewrites a book's saved choice. A book without a page count is always percentage and the toggle is hidden.
- Live helper: "+32 pages since your last session" and the updated progress bar.
- Secondary actions [F1, from M6.2]: "Add highlight" and "Add bookmark" (open the annotation form prefilled with the position typed in the modal when it is valid, else the current page). Not in the modal before annotations exist.
- Save → toast "Session saved"; streak updates; if 100%, triggers the finish dialog.

### S10. Stats

- **Period selector:** Year (dropdown) · Month · Custom range (date picker) · All time.
- **Headline numbers:** books finished, pages read, average pages per day, longest streak.
- **Yearly goal** progress (when period is a year).
- **Charts** (palette: wine, tobacco, brass; thin, minimal axes): pages per month (bars); books per year (bars, All time); genres (horizontal bars, top 8); top authors (ranked list with cover thumbnails); reading pace over time (line).
- **Reading calendar:** GitHub-style heatmap of days with sessions, brass intensity by pages read; hover shows date and pages.
- **Records:** longest book, fastest read (pages/day), highest-rated book.
- Rules shown as helper text: abandoned books don't count; books marked read without a finish date count in All time only, not in a year, month or custom range ("12 books with unknown dates").
- &#91;F2\] "Your Wrapped" cards for current and past years.
- Empty: "Your stats appear after your first session".

**Built in SPEC 37 (M7.2):** the route is `/stats` and the URL keeps the period (current year by default). Month picks any month; Custom range has two date inputs. The pages chart is per day for a month and for ranges up to 62 days, else per month. The pace line is pages per day for each month, shown from two months. Genres are the finished reads of the period. A genre or an author row opens a dialog (full screen on a phone) with the finished books behind its number: cover, title, authors, finish date, "×N" for rereads and a link to the book; an author also links to the author page (SPEC 38). A new reader sees only the empty state; a period without reading says "No reading in this period", and a panel without data is left out.

**Built in SPEC 39 (M7.3):** the calendar follows the period selector: a year shows that year (the current one up to today), all time shows the last 365 days, and a month or custom range has no calendar. Columns are weeks; the top row is Sunday in English and Monday in Spanish. Shades are fixed: 1–19, 20–39, 40–69 and 70 or more pages; a session without a page count takes the lightest. Hover shows date and pages, and a tap or the arrow keys select a day whose text shows under the grid. Two exceptions to the general rules apply to this grid: its cells are smaller than the 44px touch target (a wrong tap is harmless and the line names the day), and it uses brass as a data colour.

### S11. Profile (own and others')

- **Header:** avatar, display name (serif), @username, short bio, followers · following counts (clickable), "{n} books read this year". Own profile: "Edit profile". Others: "Follow" / "Requested" (click to cancel) / "Following" (menu: Unfollow).
- **Four favorites:** four pinned covers above the tabs (Letterboxd-style); own profile shows "Choose favorites" slots.
- **Tabs:** Library (status sub-tabs, public books only) · Reviews (public only) · Highlights (public highlights with their public notes).
- **Private profile, viewer not following:** header with avatar, name, counts, a lock and "This account is private", and the Follow request button. No tabs.
- **Followers / Following:** modal list with avatar, name, @username; own followers list has "Remove" per follower (no blocking). Own profile shows pending requests at the top of Followers with Accept / Decline.
- Profile pages are shareable links with good link previews (cover-style card with name and favorites).

**Built in SPEC 42 (M8.3):** the route is `/u/{username}` and the avatar menu "Profile" opens it. Visitors can open it too (SPEC 46, below). The tab and the library status live in the URL (`?tab=reviews`, `?status=READ`). The followers and following counts open the lists (SPEC 43, below), and "Edit profile" opens Settings → Profile (SPEC 59). The follow button reads "Follow" for a public profile and "Request to follow" for a private one; "Requested" cancels the request at once and "Following" opens a menu with "Unfollow". The favorites row sits above the tabs: another reader sees the filled covers only (nothing when there are none), the owner sees four slots and "Change favorites". The dialog lists the owner's library by title without hidden books, a pick adds the book at the next position (up to four), a selected strip shows the order and removes, and "Save favorites" toasts "Favorites updated"; on a phone it takes the whole screen. A favorite whose book is hidden or archived leaves the row and returns with the book. The Library tab has the status sub-tabs of S7 with counts, a cover grid with the rating and "×N" for rereads, and "Load more". Reviews show the rating in the viewer's scale, and a spoiler review stays hidden behind "Show". Highlights show the position, the text and the public notes. A private profile without access shows the lock, "This account is private" and the button, with no tabs and no favorites. Empty tabs say "No books yet", "No reviews yet" and "No highlights yet"; an unknown username says "We could not find this profile".

**Built in SPEC 46 (M8.7):** a visitor with no account opens `/u/{username}` of a public profile. The page sits outside the app shell: a slim bar with the wordmark, "Sign in" and "Sign up" replaces the top bar, and there is no search, bell, avatar menu or tab bar. The first HTML holds the name, @username, bio, counts and favorites; the tabs load after. The counts are plain text and the button reads "Follow" (or "Request to follow") and goes to sign-in, which returns to the profile. A private profile shows the lock and the same button, no favorites, and tells crawlers not to index it. An unknown username answers 404 with "We could not find this profile". A signed-in reader gets the usual shell on the same URL. Link previews use a 1200x630 card: wordmark, name, @username, "{n} books read this year" and the favorite covers (a plain wine tile when a cover is missing); a private profile shows only name and @username. If the API is asleep, the page shows the skeleton and the generic title "Verso". The card uses the default sans font, not Cormorant.

**Built in SPEC 43 (M8.4):** the followers and following counts are buttons when the viewer may read the profile (plain text on a private profile without access). A click opens a modal and sets `?list=followers` or `?list=following`; reload and back keep it, and the modal is full screen on a phone. Rows are avatar, name and @username and link to the profile. On the own Followers list a "Requests" block with Accept and Decline shows on top when there are requests, and each follower has "Remove" with an inline "Remove {name}? They can follow you again." confirmation. Accept, Decline and Remove refresh the counts. Empty: "No followers yet" and "Not following anyone yet". Switching the profile to public accepts every pending request.

### S12. Notifications

- **Dropdown** from the bell (latest 10, unread marked with a brass dot, "Mark all as read", "See all") and a **full page** with the complete list.
- Types \[F1\]: follow request (Accept / Decline inline) · new follower · your follow request was accepted · Goodreads import finished (link to summary) · your manual book was approved.
- Types \[F3\]: likes and comments on your activity. Types \[F4\]: club invitations, new thread replies, vote opened/closed.
- Empty: "You're all caught up".

**Built in SPEC 48 (M9.2):** the bell in the top bar shows a wine badge with the unread count (nothing at 0, "99+" above 99), polled every 60 seconds while the tab is visible and refreshed when the tab returns and after any change. From 768px it opens a panel with the latest 10, a "Mark all as read" action and a "See all" link; below 768px it opens `/notifications`. The page lists every notification, 20 at a time with "Load more". A row shows the avatar, a sentence and a relative time, with a brass dot when unread; clicking it marks it read and opens the profile (the three social types), the import summary at `/import` (import finished, SPEC 56) or the work page (manual book approved). Opening the panel or the page marks nothing. A follow request row has "Accept" and "Decline"; answering removes the row, and a request someone already answered shows the error toast "We could not answer that request. Try again." and the row goes. Empty: "You're all caught up", "New activity shows here.". Error: "We couldn't load your notifications" with "Try again"; a failed count only hides the badge. The manual-book row is written when an admin approves the book (SPEC 52, M10.3); the import row is written when the import job ends (SPEC 55).

### S13. Settings

A left sub-navigation, 200px wide (top tabs on mobile), without a Back link. `/settings` opens Profile:

1. **Profile:** photo, display name, username, bio. **Built in SPEC 59 (M12.2):** `/settings/profile`. One form for name, username and bio with "Save changes"; the photo saves on its own.
2. **Account:** email (change with verification), password, link/unlink Google. **Built in SPEC 59:** `/settings/account`. An email change is approved from the current address and then confirmed from the new one. A password change signs out other sessions. An account without a password is offered a link to set one. Google cannot be unlinked while it is the only sign-in method, and only an account with the same email can be linked.
3. **Preferences:** rating style, progress style, language (English / Español), theme (System / Light / Dark), time zone. **Built in SPEC 59:** `/settings/preferences`, every choice saves at once. The stored language and theme apply on every signed-in device.
4. **Privacy:** profile Public / Private; default annotation visibility; list of books hidden from profile (unhide each). **Built in SPEC 44 (M8.5):** `/settings/privacy`. Two radio groups, "Profile visibility" and "Default visibility of annotations" (Public or Private, each with a one-line description), save at once with the toast "Privacy updated"; a failure keeps the old value and shows an error toast. A hint says that switching to Public accepts all pending follow requests. Below, "Hidden from your profile" lists the hidden books (cover, title, authors) with "Show on profile", which toasts "Book shown on your profile" and removes the row; the rows link nowhere. Empty: "No hidden books", "Hide a book from its menu on the book page.". Loading: row skeletons. Error: message and Retry, for the settings and the list apart.
5. **Tags:** create, rename, change color (from the tag palette), delete (with count of affected books, archived ones included). Names have 1–30 characters, unique ignoring case, at most 50 tags. The name is edited in place (saved on Enter or blur, Escape restores); the color swatches open under the row and save on click; delete asks for confirmation in the row. A new tag takes the least used color. With 50 tags the create field says so and accepts nothing more. Empty: "No tags yet", "Create a tag to group your books.", with the create field as the action. Loading: row skeletons. Error: message and Retry.
6. **Yearly goal:** set or change, for the current year. Heading "Yearly goal", "Books you want to finish in {year}. Abandoned books don’t count.", a large number input (1 to 999) with the unit "books", a hint line and "Save goal". Hint: "Enter a number of books" while empty; "You’ve already read N books this year." when the number is at or below the books finished; otherwise "N more to go · about one every D days until December 31". An invalid number shows "Enter a whole number from 1 to 999." in place of the hint. Saving shows the toast "Goal updated"; a failed save keeps the draft and shows an inline error. Loading: skeleton of the number. Error: message and Retry. A goal cannot be cleared (SPEC 30).
7. **Data:** Import from Goodreads (→ S15); Export my library — choose CSV or JSON; archived books. Archived books, newest first: cover, title, authors, "Archived {date}", "Restore" and "Delete permanently" (the dialog of S8, opened on its confirmation step), with "Load more". Rows link nowhere. Empty: "No archived books", "Books you archive show here.", "Go to library". Loading: row skeletons. Error: message and Retry. The import block (heading, one line and a link to `/import`) sits above it (SPEC 56). Between them (SPEC 57), "Export your library", one line that says the JSON also has highlights, notes and reading sessions, and two secondary buttons, "Download CSV" and "Download JSON"; the pressed one reads "Preparing…" until the browser saves the file, and a failure shows the toast "We could not export your library. Try again." (too many requests shows the usual rate limit toast).
8. **Delete account:** explanation + confirmation by typing the username. **Built in SPEC 59:** `/settings/delete`, with a link to export first; after deleting, the landing page opens.

### S14. Add a book manually

- Form: title\*, author(s)\* (multiple), page count, ISBN, publisher, year, language, synopsis, genres, series + number, cover (upload, or keep the generated one with live preview).
- Helper: "Without a page count, progress for this book will be in percentage only."
- After saving: a success card offers the status picker to add the book to the library; a note says "Only you can see this book".
- Built in M10.1 (SPEC 50), route `/books/new`, reached from the search "Add it manually" link. Desktop: the cover (generated preview that follows the title and first author, or the chosen image) on the left, fields on the right; phones: one column. Fields: title and authors (rows to add and remove, at least one) are required; page count, year (up to next year), ISBN (10 or 13, checked), publisher, language (list), synopsis, genres (toggle chips from the fixed genre list, up to 5), series name and number. The page-count helper shows only while the field is empty. Cover: JPEG, PNG or WebP up to 2 MB; another type or a bigger file shows an inline error and is not uploaded. If the upload fails, the form keeps its values and offers "Continue without cover". A taken ISBN shows an error on the field with a link "Search for this ISBN". A failed save keeps the values and shows an error; the button reads "Try again". The button is disabled while saving.
- Success card: cover, title, authors, "Only you can see this book.", the add-to-library control (status picker), "Go to book" and "Add another book". The book stays private and pending review until the admin acts (S16, M10.2).

### S15. Import from Goodreads

1. **Instructions:** how to export from Goodreads (numbered steps) + file drop zone for the CSV.
2. **Map shelves:** Goodreads shelves listed; exclusive shelves map to statuses; common names ("dnf", "abandoned", "did-not-finish") are pre-mapped to Abandoned; others become tags (with a color picker); user can change each mapping.
3. **Progress:** live progress bar ("132 of 245 books"), with "You can leave this page — we'll notify you when it's done".
4. **Summary:** "245 imported · 12 need review". Review list: each unresolved book shows its Goodreads data with "Find the right book" (search) or "Keep as manual book".

Ratings convert from 5 stars to 0–100; read dates and read counts are imported.

**Built (SPEC 56).** Route `/import`, one page with a "Step N of 4" header; the step follows the user's latest job, so leaving and returning keeps the place. Entry points: Settings → Data, onboarding step 8, the Home empty state and the "import finished" notification. A picked or dropped file uploads at once (CSV only, up to 5 MB). Each shelf maps to Reading, Read, Want to read, Abandoned or Tag (with one of the eight tag colors, Slate by default); there is no "Don't import". The summary shows Imported, Need review and the skipped rows, then the review list, 20 at a time. "Find the right book" is a search dialog on the same page, so the row's shelf, rating and review apply. "Keep as manual book" creates a private book pending review. The review list is deleted 30 days after the import. A failed job returns to the upload step with a message.

### S16. Admin — manual books

- Only visible to the admin role (avatar menu → Admin).
- List of pending manual books: cover, title, author, creator, date, count of users who have it.
- Detail: the book's data side by side with a search to find an existing work; actions **Approve** (becomes public), **Reject** (stays private), **Merge** into the selected work/edition (all users' readings move to it).
- Empty: "No books pending review".
- **Built (SPEC 51).** The list is `/admin` and the detail is `/admin/manual-books/{id}`. A normal reader opening either gets the not-found page. The list has a row per pending book (cover, title, authors, "Added by …", date, "N readers have it") with a Review link; loading rows are skeletons and a failed load has a retry. The detail has the book data on the left (two columns from tablet width) and the merge search and the three decisions on the right. The merge search needs 3 characters, lists results as radio choices, and keeps **Merge into selected book** disabled until one is chosen. **Approve**, **Reject** and **Merge** each ask in a dialog; the merge dialog names the target and the number of readers and says it cannot be undone. After a decision the page returns to the list with a toast; a book someone already reviewed shows that and returns to the list. A rejected book can be listed by the API but is not shown in the UI.

## Mobile as a PWA \[F1.5\]

There is no native app. Mobile is the same web app, installable as a Progressive Web App (PWA) from the browser, with mobile-native patterns and the same visual identity. It requires an internet connection; the app shell and last-viewed data are cached so screens don't load blank.

- **Install:** web app manifest (name Verso, wine theme color, cream/charcoal background, "V" monogram icons, standalone display). An "Install Verso" prompt appears in Settings and once as a dismissible banner on Home (Android: native install prompt; iOS: short instructions "Share → Add to Home Screen").
- **Bottom tab bar below 768px** (in the browser and installed): thin line icon + label — Home · Library · Search · Stats · Profile. Active tab in wine with a brass dot. Replaces the hamburger menu. Respects safe areas (notch, home indicator).
- **Home:** bell icon top-right (badge for unread). Same sections as S1; Currently reading is a swipeable carousel.
- **Profile:** gear icon top-right → Settings.
- **Search tab:** search field with Books / Users segments; a **barcode scan** button opens the camera in the browser, reads the ISBN and goes to the matching Work page (or offers manual add if not found). Needs camera permission; show a clear fallback if denied.
- **Log progress:** a bottom sheet with large numeric input, page/percent toggle, date, Save. Vibration on save only where supported (Android); none on iOS.
- **Annotations:** add highlight/bookmark as a full-screen sheet with a large text area.
- **Modals** (edition selector, add to library, menus) become bottom sheets.
- **Push notifications (Web Push):** daily reading reminder (on/off + time picker in Settings, copy: "No reading logged today") and F1 social notifications (follow requests, new followers, accepted requests). Android: works in the browser and installed. **iPhone: only works when Verso is installed to the Home Screen** — Settings shows "Install Verso to get notifications on iPhone" when not installed.
- **Desktop-oriented:** Goodreads import and Admin work on mobile widths but are designed desktop-first.
- Onboarding: same 8 steps as full-screen pages, plus an optional final step "Turn on reminders" (asks for notification permission only after the user taps it).

## Wrapped \[F2\]

- **Availability:** from December 1 for the current year; past years always available from Stats. A Home banner announces it: "Your 2027 in reading is ready".
- **Format:** full-screen vertical slides that advance on tap (left/right tap zones, progress segments at top, pause on hold), in the dark palette with wine backgrounds and brass details, display serif for big numbers.
- **Slides:** intro · total books and pages · most-read month · top genre · top author · highest-rated book · longest book · longest streak · rereads · yearly goal met or not · quote of the year · closing summary.
- **Quote of the year:** chosen by the user before viewing, or taken from highlights marked as favorites. This adds a **favorite toggle (brass outline star) on highlights** from F2 on.
- **Share:** each slide downloads as a 9:16 image for Instagram stories, with the Verso wordmark small at the bottom.

## Feed \[F3\]

- **Location:** a section on Home, below Currently reading and Streak, titled "From people you follow", with "See more" loading older items.
- **Events:** started a book · finished a book · rated a book · published a public review · shared a public highlight. Each item: avatar, name, action sentence, time, book cover thumbnail, and the rating/review excerpt/highlight when relevant. Spoiler reviews stay hidden behind "Show".
- **Interactions:** like (outline heart, count) and comments (thread under the item; edit/delete own comments; the activity owner can delete any comment on their item).
- Respects privacy: only public items; private profiles' items are shown only to approved followers.
- New notification types: likes and comments.
- **Direct messages \[F3\]:** one-to-one chat between users. Not designed yet: needs a spec (screens, privacy rules for who can message whom, blocking/reporting, notifications, delivery without WebSockets) before any build.
- Empty: "Follow readers to see their activity here" + link to user search.

## Clubs \[F4\]

New top-bar item "Clubs" (and a sixth mobile tab, or a Clubs entry in Home — designer to propose).

- **Clubs index:** My clubs (cover, name, current book, member count, next deadline) + Discover public clubs (search, list) + "Create club".
- **Create club:** name, description, cover image, visibility (Public = searchable and joinable / Invite only = join via link). Anyone can create clubs. Roles: creator and members only.
- **Club page:** header (cover, name, description, members avatars, invite link for the creator); **Current book** with start and end dates, weekly goal ("Chapters 1–5 this week") and every member's progress on a shared bar; **Discussion** tab; **Past books** tab; **Vote** tab.
- **Discussion:** forum-style threads, one per chapter. A member only sees threads for chapters up to their own progress; later chapters appear locked: "Read up to chapter 7 to unlock". Thread: posts with avatar, name, time, text, replies; creator can delete posts.
- **Voting for the next book:** creator opens a vote with candidate books (search to add) and a closing date; members vote once; results shown after closing; the winner becomes the next current book.
- No live presence (no online/reading-now indicators).
- Creator actions: edit club, set current book and schedule, remove members, delete club. Members: leave club.
- Empty states: "You're not in any clubs yet", "No threads unlocked yet".

## AI recommendations \[F5\]

- **Home:** a "For you" row of 4–6 recommended covers. **Dedicated page** "Recommendations" with the full list.
- **Each recommendation:** cover, title, author, and a short "Why" line based on the user's library ("Because you rated *Pedro Páramo* 9.4 and saved many highlights about memory"). Actions: Add-to-library control (default Want to read) and "Not interested" (removes it and informs future suggestions).
- **Refresh:** updated weekly automatically; a "New recommendations" button with a daily limit ("2 refreshes left today"); loading state with a sober skeleton and "Preparing your recommendations".
- Only recommends books that exist in the catalog (verified), never invented titles.
- Empty: needs at least 5 rated books — "Rate a few more books to get recommendations".

## Out of scope and future

Do not design these in detail; they are recorded so nothing is assumed.

**Removed from the project:** semantic search over highlights; AI verification of manual books (manual review only); photo-to-highlight (OCR); live presence in clubs.

**Not now, maybe later \[Future\]:**

- Audiobooks with progress in minutes.
- Community data on book pages (average rating, reader counts).
- Bulk actions in the library.
- Blocking users and reporting reviews/comments.
- Duplicate suggestions in the admin panel.
- Native mobile app (e.g. Expo) consuming the same API; home-screen widgets (current book, streak).
- Offline mode.
- Reading timer (sessions stay manual).
- Streak grace days (streaks break with no exceptions).
