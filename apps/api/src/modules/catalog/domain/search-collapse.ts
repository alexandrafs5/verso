import type { WorkSearchResult } from '../../../infra/catalog/catalog-provider';

export type CollapseOptions = {
  /**
   * True on the first page only. When no group there has more than 1 edition, nothing folds,
   * so the first screen never shows only a fold button (SPEC 17).
   */
  guardVisible: boolean;
  /** Keys of works that never merge: a kept non-book is not the book it is named after (SPEC 62). */
  separate?: ReadonlySet<string>;
};

/** A row of the results: its representative work, plus every work key merged into it. */
export type CollapsedWork = WorkSearchResult & { mergedKeys: string[] };

export type CollapsedSearch = {
  items: CollapsedWork[];
  moreMatches: CollapsedWork[];
};

const squash = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Normalizes an author name the same way as a title, so the two can be compared. */
const normalizeName = (name: string): string => squash(name);

const LEADING_ARTICLES = new Set(['the', 'a', 'an', 'el', 'la', 'los', 'las', 'un', 'una']);
const EDITION_WORDS = new Set([
  'illustrated',
  'annotated',
  'ilustrado',
  'ilustrada',
  'anotado',
  'anotada',
]);

/** Drops a leading article and trailing edition words, but never every word. */
function trimTitleWords(title: string): string {
  const words = title.split(' ');
  while (words.length > 1 && EDITION_WORDS.has(words.at(-1) ?? '')) words.pop();
  if (words.length > 1 && LEADING_ARTICLES.has(words[0] ?? '')) words.shift();
  return words.join(' ');
}

function stripAuthorSuffix(title: string, authorNames: string[]): string {
  for (const name of authorNames.map(normalizeName).filter((n) => n.length > 0)) {
    for (const suffix of [` de ${name}`, ` ${name}`]) {
      if (title.length > suffix.length && title.endsWith(suffix)) {
        return title.slice(0, -suffix.length).trim();
      }
    }
  }
  return title;
}

/**
 * Title used to decide whether two results are the same book: no accents or case, no subtitle
 * after ":" or " / ", no parenthetical text, no trailing author name ("de Juan Rulfo"), no leading
 * article and no trailing edition word ("illustrated", SPEC 62).
 */
export function normalizeTitle(title: string, authorNames: string[] = []): string {
  const cut = title.split(':')[0]?.split(' / ')[0] ?? title;
  const normalized = squash(cut.replace(/\([^)]*\)/g, ' '));
  return trimTitleWords(stripAuthorSuffix(normalized, authorNames));
}

/**
 * Author name as a comparable key: no accents or case, and the words sorted, so
 * "Reyes, Alfonso" and "Alfonso Reyes" match. Open Library often gives one person several author keys.
 */
export function normalizeAuthorName(name: string): string {
  return squash(name).split(' ').filter(Boolean).sort().join(' ');
}

/**
 * Keys under which a result can be the same book as another: the same title with the same first
 * author, or with a variant of that name (same surname and first initial, "F. Fitzgerald").
 */
function groupKeys(result: WorkSearchResult): string[] {
  const title = normalizeTitle(
    result.title,
    result.authors.map((a) => a.name),
  );
  const author = result.authors[0]?.name ?? '';
  const keys = [`${title}|${normalizeAuthorName(author)}`];
  // "Fitzgerald, F. Scott" reads as "F. Scott Fitzgerald".
  const words = squash(author.split(',').reverse().join(' ')).split(' ');
  if (words.length > 1) keys.push(`${title}|${words.at(-1)}|${words[0]?.[0]}`);
  return keys;
}

/** A missing or zero count is treated as 1 for folding. */
const effectiveCount = (result: WorkSearchResult): number => Math.max(result.editionCount, 1);

/**
 * Merges near-duplicate results of one provider page and splits the 1-edition tail into
 * `moreMatches`. Pure and order-preserving: a group sits where its first member was, and the
 * input is not sorted again.
 */
export function collapseSearchResults(
  results: WorkSearchResult[],
  opts: CollapseOptions,
): CollapsedSearch {
  const groups: WorkSearchResult[][] = [];
  const groupByKey = new Map<string, WorkSearchResult[]>();
  for (const result of results) {
    const keys = opts.separate?.has(result.olWorkKey) ? [result.olWorkKey] : groupKeys(result);
    let members = keys.map((key) => groupByKey.get(key)).find((group) => group !== undefined);
    if (members) members.push(result);
    else {
      members = [result];
      groups.push(members);
    }
    for (const key of keys) groupByKey.set(key, members);
  }

  const merged = groups.map((members): CollapsedWork => {
    // Ties go to the first member in provider order.
    const representative = members.reduce((best, m) =>
      m.editionCount > best.editionCount ? m : best,
    );
    return {
      ...representative,
      coverUrl:
        representative.coverUrl ?? members.find((m) => m.coverUrl !== null)?.coverUrl ?? null,
      editionCount: members.reduce((sum, m) => sum + m.editionCount, 0),
      mergedKeys: members.map((m) => m.olWorkKey),
    };
  });

  const anyPopular = merged.some((m) => effectiveCount(m) > 1);
  if (opts.guardVisible && !anyPopular) return { items: merged, moreMatches: [] };

  return {
    items: merged.filter((m) => effectiveCount(m) > 1),
    moreMatches: merged.filter((m) => effectiveCount(m) <= 1),
  };
}
