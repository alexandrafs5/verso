# SPEC 63 — Book data from Wikidata and Wikipedia

> **Status:** Implemented
> **Depends on:** SPEC 18, SPEC 62
> **Date:** 2026-12-14
> **Objective:** Complete Open Library book pages with a description in the reader's language, the right first year and a missing genre, from Wikidata and Wikipedia (ROADMAP M13.2).

## Why this spec exists

Open Library has English descriptions only, wrong years (Gatsby: 1920 instead of 1925) and works without genres.
A check of 30 popular books on 2026-12-14 found 23 in Wikidata, 20 with a year, 21 with a genre and 19 with a Spanish Wikipedia article.
Both sources are free and need no key.

## Scope

**In:**

- A `BookEnrichmentProvider` interface in `apps/api/src/infra/enrichment`, a `WikimediaProvider`, and a fake for tests.
- Matching by Open Library id only (Wikidata property P648). No matching by title.
- **Description:** the Wikipedia summary in the reader's language, with "From Wikipedia" and a link (the licence requires it). Without one, today's behaviour: the edition blurb in that language, else the Open Library text.
- **Year:** the Wikidata publication year replaces the Open Library year on the work page and the book detail.
- **Genre:** only when Open Library gives no chip. Wikidata genres go through the existing keyword mapping.
- Cache in `ExternalCache` for 30 days, misses included.

**Out of scope:**

- Titles and covers. Titles are never translated.
- Years in search results (one extra call per row).
- Series (SPEC 64) and authors (SPEC 65).
- New tables. Nothing is written to the catalog.

## Data model

No database change. `GET /v1/works/{ref}` accepts `locale` (`en` or `es`). `WorkDetail` gets `descriptionSource: { name: 'WIKIPEDIA'; url: string } | null`.

## Implementation plan

1. Interface and fake.
2. `WikimediaProvider`: Wikidata query, then the Wikipedia REST summary. 3 s timeout, `User-Agent` with the existing contact.
3. Cache, including "not found".
4. Pure merge rule in `domain/`: which value wins.
5. Use it in `getWork` (Open Library and saved works).
6. Shared schema, then web: description source line.
7. ADR-011 (Wikimedia as a second source), ARCHITECTURE §7, DESIGN S3 and S8. Change the DESIGN rule "metadata is never translated" to "titles are never translated".
8. `e2e`: a fake Wikimedia server next to the fake Open Library; base URLs refused in production.

## Acceptance criteria

- [x] A Spanish reader sees the Spanish description of a matched book, with a link to Wikipedia.
- [x] A book without a match looks as today.
- [x] When Wikimedia is down or slow, the page still loads with Open Library data.
- [x] A matched book shows the Wikidata year.
- [x] Unit, integration (with the unauthorized case) and e2e tests pass.

### UI states: description source line

- [x] **Normal:** "From Wikipedia" link under the description.
- [x] **Loading:** part of the page skeleton.
- [x] **Empty:** no line when the text is not from Wikipedia.
- [x] **Error:** falls back to Open Library text, no message.
- [x] **Light theme:** tokens only.
- [x] **Dark theme:** tokens only.
- [x] **Mobile:** wraps, no sideways scroll.
- [x] **Desktop:** aligned with the description.

## Decisions

- **Yes:** Wikipedia with Open Library as fallback (chosen by the owner).
- **Yes:** match by id only. A wrong description is worse than an English one.
- **No:** Hardcover (beta, token, limits on public sites) and Google Books (more duplicates, no works).

## Risks

| Risk                              | Mitigation                                     |
| --------------------------------- | ---------------------------------------------- |
| Wikidata query service throttles  | 30 day cache, best effort, short timeout       |
| First page view is slower         | Calls run in parallel with Open Library        |
| Niche books have no match         | Same page as today                             |
