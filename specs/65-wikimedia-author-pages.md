# SPEC 65 — Author pages from Wikidata and Wikipedia

> **Status:** Implemented
> **Depends on:** SPEC 18, SPEC 62, SPEC 63, SPEC 64
> **Date:** 2026-12-14
> **Objective:** Show a photo, a biography in the reader's language and dates on author pages (ROADMAP M13.4).

## Why this spec exists

Biographies are English or missing, and many authors have no photo.
A check of 29 authors on 2026-12-14 found 27 in Wikidata, 21 with a photo and 23 with a Spanish Wikipedia article.

## Scope

**In:**

- Match by Open Library author id (P648).
- **Biography:** the Wikipedia summary in the reader's language, with its link. Without one, the Open Library biography.
- **Photo:** Wikimedia Commons (P18), with a "Wikimedia Commons" link to the file page for its licence. Without one, today's photo.
- **Dates:** birth and death years from Wikidata.
- The author works list uses Wikidata years in one batched query.
- `img-src` of the web Content-Security-Policy allows the two Wikimedia hosts.

**Out of scope:**

- Merging duplicate author records.
- Downloading or storing photos.
- Matching by name.

## Data model

No database change. `GET /v1/authors/{ref}` accepts `locale`. `AuthorDetail` gets `bioSource` and `photoSource` (`{ name; url } | null`).

## Implementation plan

1. `findAuthor` and `findWorkYears` in the provider and its fake, cached.
2. Merge rule in `domain/`.
3. Use it in `getAuthor` (Open Library and saved authors).
4. Shared schema, then web: photo, biography, source links, English and Spanish.
5. CSP and its test.
6. Documents: ARCHITECTURE §7 and §10, DESIGN S5.
7. `e2e`: author data in the fake server; extend `work.spec.ts`.

## Acceptance criteria

- [x] A matched author shows photo, biography in Spanish for a Spanish reader, and years.
- [x] Both sources are linked.
- [x] An unmatched author looks as today.
- [x] No Content-Security-Policy error in the console.
- [x] Wikimedia down: the page still loads.
- [x] Unit, integration (with the unauthorized case) and e2e tests pass.

### UI states: author header

- [x] **Normal:** photo, years, biography, source links.
- [x] **Loading:** the current skeleton.
- [x] **Empty:** no photo shows today's placeholder; no biography shows nothing.
- [x] **Error:** a broken image falls back to the placeholder.
- [x] **Light theme:** tokens only.
- [x] **Dark theme:** tokens only.
- [x] **Mobile:** photo above the text.
- [x] **Desktop:** photo beside the text.

## Decisions

- **Yes:** photo, biography and dates (chosen by the owner).
- **No:** proxying images through our API. It costs free-tier bandwidth.
