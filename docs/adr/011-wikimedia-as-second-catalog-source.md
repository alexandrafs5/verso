# ADR-011: Wikimedia as a second catalog source

Status: Accepted

## Context

Open Library has English descriptions only, some wrong first publication years and works without genres. A second source must be free, need no card and allow use on a public site.

## Decision

Wikidata (facts) and Wikipedia (summaries) complete Open Library pages through a `BookEnrichmentProvider`. Works are matched by Open Library id only (Wikidata property P648), never by title. Nothing is written to the catalog; answers, misses included, are cached in `ExternalCache` for 30 days. Titles and covers stay from Open Library.

Rejected: Hardcover (beta, needs a token, limits on public sites) and Google Books (more duplicates, no works).

## Consequences

- Readers get descriptions in their language, with the attribution link the licence requires.
- Books without a Wikidata match look as before.
- A slow or failing Wikimedia costs up to two 3 s timeouts on an uncached page, never an error.
