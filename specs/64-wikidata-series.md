# SPEC 64 — Series from Wikidata

> **Status:** Implemented
> **Depends on:** SPEC 18, SPEC 20, SPEC 63
> **Date:** 2026-12-14
> **Objective:** Show series with their real books and numbers when Wikidata knows them (ROADMAP M13.3).

## Why this spec exists

Series come from Open Library subject tags today. They have no numbers, miss books and include others.

## Scope

**In:**

- The work page takes the series and the position from Wikidata (P179, P1545): "Book 2" and a link.
- The series page `wd:Q…` lists the members in order. Members without a number go after, by year.
- A member needs an Open Library id, so it can be opened and added. Others are left out.
- Without Wikidata data, the current Open Library series works as today.

**Out of scope:**

- Storing series in our tables.
- Translating series names. The English label is used, like the titles.
- Fixing a wrong entry in Wikidata.

## Data model

No database change. Series ids accept `wd:Q<number>` besides `ol:<name>` and a UUID. `works[].position` is already in the contract.

## Implementation plan

1. `listSeries` in the enrichment provider and its fake, cached.
2. Pure ordering rule in `domain/`: numbered, then by year; decimals such as 0.5 allowed.
3. Work page: Wikidata series first, Open Library tags second.
4. Series endpoint for `wd:` ids, joined with Open Library covers and library status.
5. Web: position on the work page and the series list, English and Spanish.
6. Documents: ARCHITECTURE §7, DESIGN S3 and S6.
7. `e2e`: a numbered series in the fake server; extend `work.spec.ts`.

## Acceptance criteria

- [x] A series known to Wikidata lists its books in number order with numbers.
- [x] A work page of that series says its position and links to it.
- [x] A series unknown to Wikidata looks as today.
- [x] An unknown id answers 404 and a malformed one 400; without a session, 401.
- [x] Unit, integration and e2e tests pass.

### UI states: series page

- [x] **Normal:** numbered list.
- [x] **Loading:** the current skeleton.
- [x] **Empty:** the current "not found".
- [x] **Error:** the current retry.
- [x] **Light theme:** tokens only.
- [x] **Dark theme:** tokens only.
- [x] **Mobile:** numbers do not push titles off screen.
- [x] **Desktop:** as today plus numbers.

## Decisions

- **Yes:** Wikidata first, tags as fallback.
- **No:** mix both lists. It brings the wrong books back.
