# SPEC 23 — Tags: management and assignment (M4.5)

> **Status:** Implemented
> **Depends on:** SPEC 03, SPEC 05, SPEC 06, SPEC 12, SPEC 18, SPEC 19, SPEC 21, SPEC 22
> **Date:** 2026-12-08
> **Objective:** Let a signed-in user create, rename, recolor and delete tags in Settings → Tags, and assign them to books from the library grid.

## Why this spec exists

SPEC 19 added the `Tag` and `UserBookTag` tables. SPEC 22 added the tag filter on `/library`. Nothing creates or assigns a tag yet.

This is also the first part of Settings (S13) to be built. The avatar menu already links to `/settings`, which does not exist.

The S7 tag row is hidden for a user without tags, and below 768px DESIGN reaches Settings through Profile (M8). A phone user would have no way to create a first tag. This spec makes "Manage tags" always visible.

The scope is larger than the usual PR (five endpoints, a new screen and a change to the library). The user chose one spec and one PR. Each implementation step is commitable on its own.

## Scope

**In:**

- `GET`, `POST /v1/tags` and `PATCH`, `DELETE /v1/tags/{id}`.
- `PUT /v1/library/{id}/tags`.
- Shared contract and tag name rules: 1 to 30 characters, at most 50 tags per user.
- Web routes `/settings` (redirect) and `/settings/tags`, with the Settings sub-navigation.
- Create, rename, recolor and delete on `/settings/tags`, with its loading, empty and error states.
- Tags in the quick menu of a library grid card.
- A "Manage tags" link on S7 and in the quick menu, visible also without tags.
- EN and ES strings, and tests.
- Doc updates: `ARCHITECTURE.md` §8, `docs/DESIGN.md` S7 and S13, and `ROADMAP.md` (tick M4.5).

**Out of scope (for future specs):**

- The other Settings sections (M5.6, M8.5, M11.5, M12.2).
- Tags on book detail S8 (M5.4).
- A quick menu or tag actions in the list view.
- Creating a tag from the quick menu or from the S7 chip row.
- "Hide from profile" in the quick menu (M6.3).
- A Profile gear or another new entry to Settings (M8).
- Tag colors in Goodreads shelf mapping (M11).
- Manual tag order, merging tags, bulk assignment and undo of a delete.
- Archive, restore and delete of books (M4.6).
- Playwright e2e for these screens.

## Data model

No migration. `Tag` and `UserBookTag` come from SPEC 19. `Tag.name` is `citext`, unique per user.

### Shared contract

```ts
// packages/shared/src/tags.ts
export const TAG_NAME_MAX = 30;
export const TAGS_PER_USER_MAX = 50;

export const tagIdSchema = z.string().uuid();
export const tagNameSchema = /* trim, collapse inner whitespace to one space, then 1..TAG_NAME_MAX */;

export const createTagBodySchema = z.object({
  name: tagNameSchema,
  color: tagColorSchema,
});

export const updateTagBodySchema = /* { name?, color? }, at least one */;

export const tagSchema = libraryTagSchema.extend({
  bookCount: z.number().int().min(0), // links, archived books included
});

export const tagListResponseSchema = z.object({
  items: z.array(tagSchema), // by name
});

export const setBookTagsBodySchema = z.object({
  tagIds: z.array(tagIdSchema).max(TAGS_PER_USER_MAX), // the full new set, [] removes all
});

export const bookTagsResponseSchema = z.object({
  userBookId: z.string().uuid(),
  tags: z.array(libraryTagSchema), // by name
});
```

`tagColorSchema` and `libraryTagSchema` stay in `library.ts`.

New error codes in `packages/shared/src/problem.ts`:

| Code | Status | When |
| --- | --- | --- |
| `TAG_NAME_TAKEN` | 409 | The user already has a tag with this name, ignoring case |
| `TAG_LIMIT_REACHED` | 409 | A create by a user who has 50 tags |
| `TAG_NOT_FOUND` | 422 | `PUT .../tags` names an unknown tag or another user's tag |

### Endpoints

| Method and path | Body | Success |
| --- | --- | --- |
| `GET /v1/tags` | None | `200` `tagListResponseSchema` |
| `POST /v1/tags` | `{ name, color }` | `201` `tagSchema` |
| `PATCH /v1/tags/{id}` | `{ name?, color? }` | `200` `tagSchema` |
| `DELETE /v1/tags/{id}` | None | `204` |
| `PUT /v1/library/{id}/tags` | `{ tagIds }` | `200` `bookTagsResponseSchema` |

- Guards: `SessionGuard`, `UserThrottlerGuard` and the global `OriginGuard`.
- The four writes use the `writes` bucket. `GET` has no rate limit.
- `GET /v1/tags` has no cursor, because a user has at most 50 tags.
- Every query is scoped to the session user.
- A `PATCH` that only changes the case of the name succeeds.
- A `DELETE` removes the tag and its links, and keeps the books.
- `PUT` replaces the whole set of the book. Repeated ids count once.
- The current set sent again returns `200` and changes no row.

Errors:

| Case | Answer |
| --- | --- |
| No session | `401 UNAUTHENTICATED` |
| Missing or wrong `Origin` on a write | `403 ORIGIN_NOT_ALLOWED` |
| Invalid `{id}` or body | `400 VALIDATION_ERROR` |
| `PATCH` or `DELETE` of an unknown or foreign tag | `404 NOT_FOUND` |
| `PUT` on an unknown, foreign or archived book | `404 NOT_FOUND` |
| `PUT` with an unknown or foreign tag id | `422 TAG_NOT_FOUND`, nothing written |
| Duplicate name on create or rename | `409 TAG_NAME_TAKEN` |
| Create above the limit | `409 TAG_LIMIT_REACHED` |
| Over the rate limit | `429 RATE_LIMITED` |

### Write rules

- A create runs in one transaction. It takes a per-user advisory lock, counts the tags and inserts. Two parallel creates cannot pass the limit.
- The unique index decides duplicates. The service maps its violation to `TAG_NAME_TAKEN`.
- `PUT .../tags` runs in one transaction. It locks the `UserBook` row as in SPEC 21, then reads the tags with a share lock, then writes the links. A parallel tag delete cannot leave a half write.

### Modules

```
apps/api/src/modules/library/
├─ tags.controller.ts        /v1/tags
├─ tags.service.ts           also used by PUT /v1/library/{id}/tags
├─ tags.repository.ts
└─ library.controller.ts     adds PUT :id/tags
```

The `library` module owns tags (`ARCHITECTURE.md` §7).

### Web

```
apps/web/src/app/(app)/settings/
├─ layout.tsx        title and sub-navigation
├─ page.tsx          redirects to /settings/tags
└─ tags/page.tsx
apps/web/src/features/tags/        list, row, color swatches, create row, hooks, default color
apps/web/src/features/settings/    SettingsShell
apps/web/src/features/library/     CardMenu, LibraryFilters, LibraryPage, LibrarySkeleton, a tag assignment hook
```

- `queryKeys.tags` is `['tags']`.
- A successful create, rename, recolor or delete marks `tags` and every `library` query stale.
- A successful assignment marks `tags` stale.

## Screen behavior

### Settings shell

- A "Back" button above the title, as on S2, S3, S5, S6 and S7. It goes back in history, or to Home.
- Title "Settings".
- Sub-navigation with one entry, "Tags", marked with `aria-current`. It sits on the left from 768px and as a top tab below 768px.
- `/settings` redirects to `/settings/tags`.
- The routes need a session and finished onboarding, as the other app screens.

### Settings → Tags

- Heading "Tags" and the text "Your own shelves. A book can have many."
- One row per tag, by name: color button, name field, book count ("1 book", "2 books") and "Delete".
- The rows follow the prototype in `docs/design/`, built with our components and tokens.

Rename:

- The name is an inline field with an accessible label that names the tag.
- Enter or blur saves. Escape restores the saved name.
- An unchanged name sends no request.
- An empty name, a name that is too long or a taken name shows an error under the field. The field keeps the typed text and the stored name does not change.

Recolor:

- The color button opens the eight swatches under the row. The button has `aria-expanded`.
- The swatches are a radio group. The arrow keys move the focus, and Enter, Space or a click pick. Each one has a color name in EN and ES. The current one is marked by more than its color.
- A click saves at once and closes the swatches. Escape closes them.

Create:

- A row under the list: a name field and a "Create tag" button. Enter submits.
- The new tag takes the color that the fewest tags use. A tie takes the first in `TAG_COLORS` order.
- Success shows the toast "Tag created", empties the field and keeps the focus in it.
- With 50 tags, the field and button accept nothing and are marked disabled, with the text "You have the maximum of 50 tags". The field keeps the focus after the 50th create.
- A create that fails with `TAG_LIMIT_REACHED` shows that text and reloads the list.

Delete:

- "Delete" turns the row into a confirm line: the message, "Delete tag" and "Cancel". The focus starts on "Cancel".
- The message names the count: "Delete "{name}"? It is on {count} books." With 0 books: "Delete "{name}"? No books use it."
- The count includes archived books.
- Escape or "Cancel" closes the line and returns the focus to "Delete".
- Success shows the toast "Tag deleted". The focus moves to the next row, else the previous one, else the create field.

Pending and failure:

- While a row saves or deletes, its controls do nothing and `aria-busy` is set. Other rows keep working. A control that may hold the focus uses `aria-disabled` or `readOnly`, so the focus is not lost.
- A name whose save failed is not sent again on blur. Enter sends it again.
- A failed delete keeps the confirm line.
- There is no optimistic update on this screen.
- `TAG_NAME_TAKEN` and name rules show under the field. Texts: "A tag with this name already exists", "Name the tag", "Use at most 30 characters".
- `NOT_FOUND` reloads the list and shows "This tag no longer exists".
- `RATE_LIMITED` shows the existing `common.rateLimited` toast.
- Any other failure shows "We could not save the tag. Try again." or, for a delete, "We could not delete the tag. Try again."

States:

| State | Behavior |
| --- | --- |
| Loading | Row-shaped skeletons under the heading |
| Empty | Heading "No tags yet", text "Create a tag to group your books.", and the create row as the primary action |
| Load error | `ErrorState` with Retry |

### S7: "Manage tags" link

- It sits in the tag row under the tabs, at its end, and goes to `/settings/tags`.
- It shows for every user, also without tags and with an empty library.
- The chips still show only for a user with tags.
- The loading skeleton reserves the height of the row, so the books do not move when they load.

### S7: tags in the quick menu

- The menu of a grid card has the status group, then a "Tags" group, then "Manage tags".
- Each tag is a checkbox item with its color dot and name. The tag list comes from the library response.
- A user without tags sees no "Tags" group, only "Manage tags" under the statuses.
- Picking a tag does not close the menu.
- The menu scrolls when it is taller than the space on screen.

Saving:

- Each toggle sends the full new set with `PUT`.
- The update is optimistic. The checkbox, the card data and the list view data change at once.
- Requests for one book run one after another.
- A failure restores the server state by reloading the library, with a toast.
- While the menu is open, the library does not reload because of a successful toggle.
- When the menu closes after a change, the library reloads. A book that no longer matches the tag filter leaves, and the counts change. The focus moves as for a status change (SPEC 22).

| Failure | Toast (EN) |
| --- | --- |
| `TAG_NOT_FOUND` | "A tag no longer exists" |
| `NOT_FOUND` | "This book is no longer in your library" |
| `RATE_LIMITED` | the existing `common.rateLimited` |
| Anything else | "We could not save the tags. Try again." |

ES strings are written during implementation and checked by the user.

## Implementation plan

1. Add `tags.ts` and the three error codes to `packages/shared`, with tests. Verify: `pnpm typecheck && pnpm test`.
2. Add the tag repository, service and controller with `GET` and `POST`, with HTTP tests. Verify: `pnpm --filter api test`.
3. Add `PATCH` and `DELETE /v1/tags/{id}`, with HTTP tests. Verify: `pnpm --filter api test`.
4. Add `PUT /v1/library/{id}/tags`, with HTTP and concurrency tests. Verify: `pnpm --filter api test`.
5. Add the Settings layout, the redirect and `/settings/tags` with the list, skeleton, empty and error states, create, and EN and ES strings. Add any missing `put` or `delete` method to `api-client`. Verify: create a tag with `pnpm dev`.
6. Add rename and recolor, with component tests. Verify: rename and recolor with the keyboard only.
7. Add the delete confirm line and its focus handling, with component tests. Verify: delete a tag that is on a book.
8. Add the "Manage tags" link on S7. Verify: open it from a phone width with no tags.
9. Add the tag items to the card menu, the assignment hook and the reload on close, with component tests. Verify: assign tags with and without an active filter.
10. Update `ARCHITECTURE.md` §8, `docs/DESIGN.md` S7 and S13 and `ROADMAP.md`. Run `pnpm lint && pnpm typecheck && pnpm test`.

Integration tests need Postgres (`docker compose up -d`). Manual checks need `pnpm dev` and an onboarded session with saved books.

## Acceptance criteria

Tag endpoints:

- [x] All five routes return `401` without a session, and the four writes return `403` without a correct `Origin`.
- [x] `GET /v1/tags` returns only the session user's tags, by name.
- [x] `bookCount` counts archived books too.
- [x] A name is trimmed and its inner whitespace collapsed before it is stored.
- [x] An empty name, a name over 30 characters or an unknown color returns `400`.
- [x] "favorites" returns `409 TAG_NAME_TAKEN` when the user has "Favorites", on create and on rename.
- [x] Renaming "favorites" to "Favorites" succeeds.
- [x] Two users can hold the same name.
- [x] The 51st create returns `409 TAG_LIMIT_REACHED`, also when two creates run at once with 49 tags.
- [x] `PATCH` and `DELETE` of another user's tag return `404` and change nothing.
- [x] A `PATCH` without `name` and `color` returns `400`.
- [x] A delete removes the links and keeps the books.

Assignment endpoint:

- [x] `PUT` adds and removes links so that the book has exactly the sent set.
- [x] `[]` removes every tag of the book.
- [x] A foreign or unknown tag id returns `422 TAG_NOT_FOUND` and writes nothing.
- [x] A foreign, archived or unknown book returns `404` and writes nothing.
- [x] A malformed `{id}` or more than 50 ids returns `400`.
- [x] All four writes count against the `writes` bucket.

Web:

- [x] `/settings` redirects to `/settings/tags`, and the avatar menu link works.
- [x] A created tag shows in the list, in the S7 chip row and in the card menu without a page reload.
- [x] A rename saves on Enter and on blur, and Escape restores the name.
- [x] The delete line shows the right count, and "Cancel" changes nothing.
- [x] A new tag takes the least used color.
- [x] With 50 tags, create is disabled and says why.
- [x] Each failure in this spec shows its message in EN and ES.
- [x] "Manage tags" shows on S7 for a user without tags.
- [x] A toggle in the card menu flips at once and keeps the menu open.
- [x] Three fast toggles end with the stored set equal to the checkboxes.
- [x] A failed toggle shows a toast and the checkboxes show the stored set.
- [x] With a tag filter, the card leaves only after the menu closes, and the focus is not lost.
- [x] The list view has no new actions.
- [x] Settings, swatches, confirm line and card menu work with the keyboard only, with a visible focus ring.
- [x] New UI strings come from `packages/i18n`, no component uses a raw hex color, and no emoji appears.

Docs and checks:

- [x] `ARCHITECTURE.md` §8 describes the five routes, their errors and the missing cursor.
- [x] `docs/DESIGN.md` S7 and S13 match this spec.
- [x] `ROADMAP.md` ticks M4.5.
- [x] `pnpm lint && pnpm typecheck && pnpm test` pass.

### UI states: Settings → Tags

- [x] **Normal:** heading, rows with color, name, count and delete, and the create row.
- [x] **Loading:** row-shaped skeletons, with no layout jump.
- [x] **Empty:** "No tags yet", its text and the create row.
- [x] **Error:** a load failure can be retried, and each write failure shows its message.
- [x] **Light theme:** all states and all eight swatches are visible and use tokens.
- [x] **Dark theme:** all states and all eight swatches are visible and use tokens.
- [x] **Mobile:** top tab, 44px targets and no horizontal scroll with a 30-character name in EN and ES.
- [x] **Tablet:** left sub-navigation, no horizontal scroll.
- [x] **Desktop:** left sub-navigation, content within 1200px.

### UI states: S7 tag row and card menu

- [x] **Normal:** chips with "Manage tags", and a menu with statuses, tags and the link.
- [x] **Loading:** the library skeleton reserves the tag row, so the books do not move.
- [x] **Empty:** without tags, the row has only the link and the menu has no "Tags" group.
- [x] **Error:** a failed toggle shows a toast and the stored tags.
- [x] **Light theme:** dots, checks and the link are legible and use tokens.
- [x] **Dark theme:** dots, checks and the link are legible and use tokens.
- [x] **Mobile:** the menu fits the screen and scrolls with 50 tags, and a long name truncates.
- [x] **Desktop:** the card overlay stays while its menu is open.

## Decisions

- **Yes:** one spec and one PR. Chosen by the user over two PRs.
- **Yes:** names of 1 to 30 characters and 50 tags per user. 50 is also the limit of the library tag filter.
- **No:** longer names, or no cap.
- **Yes:** "Manage tags" is always visible on S7 and in the card menu. It changes DESIGN S7.
- **No:** keeping the link only for users with tags, or creating tags from the card menu.
- **Yes:** `/settings` redirects to Tags, and the sub-navigation lists only built sections.
- **No:** disabled entries for unbuilt sections, or an index page.
- **Yes:** the delete count includes archived books, because the delete changes them too. The prototype excludes them.
- **Yes:** an inline confirm line, as in the prototype.
- **No:** a dialog, or delete with undo.
- **Yes:** inline rename saved on Enter or blur, swatches that save on click, and a default color for new tags.
- **No:** an edit mode with a Save button.
- **Yes:** assignment from the grid card menu only, as DESIGN S7 and ROADMAP say.
- **No:** a quick menu in the list view.
- **Yes:** optimistic tag toggles, because the menu stays open and a cold server is slow. Status changes stay non-optimistic.
- **No:** waiting for each request, or one request when the menu closes.
- **Yes:** a filtered card leaves when the menu closes.
- **Yes:** `422 TAG_NOT_FOUND` for a bad tag id.
- **No:** ignoring bad ids.
- **Yes:** `GET /v1/tags` returns `{ items }` without a cursor. This is an exception to the §8 list convention, because the list has a hard cap.
- **Yes:** a "Back" button on Settings, for the same behavior as the other screens.
- **Yes:** a skeleton row for the tag row, changed after review. Every user now has the row.

## Risks

| Risk | Mitigation |
| ---- | ---------- |
| A deleted tag stays in a `/library?tags=` URL in the history | The empty state offers "Clear tags". The API treats an unknown filter id as no match (SPEC 22) |
| Fast toggles reach the writes rate limit (120 per minute) | The failure restores the stored set and shows the rate limit message |
| A blur save fires while the user presses "Delete" on the same row | A press during the save does nothing, and a component test covers it |
| Dark tag colors (navy, oxblood) are faint on the dark theme | The dot keeps its border, as in `TagChip`. The swatches use the same border |
| The advisory lock and the share lock are raw SQL | Each lives in one repository method, uses parameters and has an integration test |

## What is **not** in this spec

- Other Settings sections, or a new way into Settings.
- Tags on book detail or in the list view.
- Creating tags outside Settings.
- Tag order, merge, bulk assignment or undo.
- Hiding, archiving or deleting books.
- Goodreads shelf mapping.
