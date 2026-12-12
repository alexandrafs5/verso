export type MatchCandidate = { olWorkKey: string; title: string; authors: string[] };

/** Lowercase, no diacritics, no trailing `(Series, #n)`, no subtitle, words joined by one space. */
export function normalizeTitle(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*$/, '')
    .split(':')[0]!
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** The last word of a name, normalized: "J. K. Rowling" and "Rowling, J.K." give `rowling`. */
export function surname(name: string): string {
  const flipped = name.includes(',') ? name.split(',')[0]! : name;
  const words = normalizeTitle(flipped).split(' ').filter(Boolean);
  return words.length > 0 ? words[words.length - 1]! : '';
}

/**
 * Strict match of a Goodreads row against Open Library search results (SPEC 55). Only the top
 * result is considered: the title must be equal after normalization and the surname of the first
 * Goodreads author must be the surname of one author of the result. Pure: no Nest or Prisma.
 */
export class BookMatcher {
  pick(
    row: { title: string; author: string },
    candidates: readonly MatchCandidate[],
  ): MatchCandidate | null {
    const top = candidates[0];
    if (!top) return null;
    const title = normalizeTitle(row.title);
    if (title === '' || title !== normalizeTitle(top.title)) return null;
    const wanted = surname(row.author);
    if (wanted === '') return null;
    return top.authors.some((author) => surname(author) === wanted) ? top : null;
  }
}

/** Open Library search text of a Goodreads row: the title without its `(Series, #n)` tail, then the author. */
export function searchQuery(row: { title: string; author: string }): string {
  return `${row.title.replace(/\s*\([^)]*\)\s*$/, '').trim()} ${row.author}`.trim();
}
